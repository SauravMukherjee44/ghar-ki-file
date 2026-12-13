import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, call

from starlette.websockets import WebSocketDisconnect

from app import assistant, domain, family, live, memories


class LiveReplyTest(unittest.IsolatedAsyncioTestCase):
    async def test_spoken_navigation_overrides_the_models_memory_intent(self):
        content = lambda text, complete=False: SimpleNamespace(
            interrupted=False, input_transcription=SimpleNamespace(text=text),
            output_transcription=None, model_turn=None, turn_complete=complete,
        )
        tool = SimpleNamespace(function_calls=[SimpleNamespace(
            id="lookup-1", name="lookup_household", args={"intent": "memory", "query": "family memories"},
        )])

        for timing in ("before tool", "after tool", "tool missing"):
            with self.subTest(timing=timing):
                async def receive():
                    if timing == "after tool":
                        yield SimpleNamespace(tool_call=tool, server_content=None)
                        yield SimpleNamespace(tool_call=None, server_content=content("Open Family Memories."))
                    elif timing == "tool missing":
                        yield SimpleNamespace(tool_call=None, server_content=content("Open Family Memories.", complete=True))
                    else:
                        yield SimpleNamespace(tool_call=tool, server_content=content("Open Family Memories."))
                    raise WebSocketDisconnect()

                state = domain.new_household()
                socket = Mock(send_json=AsyncMock(), send_bytes=AsyncMock())
                session = SimpleNamespace(receive=receive, send_tool_response=AsyncMock())
                store = Mock(apply=Mock(side_effect=lambda _key, operation: operation(state)))
                with self.assertRaises(WebSocketDisconnect):
                    await live.replies(socket, session, SimpleNamespace(FunctionResponse=dict), store, "sample")
                answers = [event.args[0] for event in socket.send_json.call_args_list if event.args[0]["type"] == "answer"]
                self.assertEqual(answers[-1]["answer"]["destination"], "memories")
                if timing != "before tool":
                    self.assertTrue(answers[-1]["synthesize"])
                else:
                    response = session.send_tool_response.call_args.kwargs["function_responses"][0]
                    self.assertEqual(response["response"]["speech"], "Opening Family Memories.")

    async def test_tool_turn_completion_keeps_subsequent_audio_grounded(self):
        def event(*, tool=None, audio=None, complete=False):
            part = SimpleNamespace(inline_data=SimpleNamespace(data=audio))
            return SimpleNamespace(tool_call=tool, server_content=SimpleNamespace(
                interrupted=False,
                input_transcription=None,
                output_transcription=None,
                model_turn=SimpleNamespace(parts=[part]) if audio else None,
                turn_complete=complete,
                turn_complete_reason=None,
            ))

        lookup = SimpleNamespace(function_calls=[SimpleNamespace(
            id="lookup-1", name="lookup_household", args={"intent": "memory", "topic": "water-shutoff"},
        )])

        async def receive():
            yield event(audio=b"before lookup")
            yield event(tool=lookup)
            yield event(complete=True)
            yield event(audio=b"grounded audio")
            yield event(complete=True)
            yield event(audio=b"after completion")
            raise WebSocketDisconnect()

        answer = {"speech": "The valve is beside the kitchen sink.", "code": "memory"}
        socket = Mock(send_json=AsyncMock(), send_bytes=AsyncMock())
        session = SimpleNamespace(receive=receive, send_tool_response=AsyncMock())
        store = Mock(apply=Mock(return_value=answer))

        with self.assertRaises(WebSocketDisconnect):
            await live.replies(socket, session, SimpleNamespace(FunctionResponse=dict), store, "sample")

        self.assertEqual(socket.mock_calls, [
            call.send_json({"type": "lookup"}),
            call.send_json({"type": "answer", "answer": answer}),
            call.send_bytes(b"grounded audio"),
            call.send_json({"type": "turn"}),
        ])


class HouseholdAssistantTest(unittest.TestCase):
    def setUp(self):
        self.state = domain.new_household()

    def resolve(self, intent, **fields):
        return assistant.resolve(self.state, assistant.HouseholdRequest(intent=intent, **fields))

    def test_guidance_capabilities_and_refusals_do_not_return_personal_records(self):
        for intent, fields in (
            ("capabilities", {}), ("guidance", {"topic": "household_budget"}), ("out_of_scope", {}),
        ):
            with self.subTest(intent=intent):
                answer = self.resolve(intent, **fields)
                self.assertEqual(answer["code"], intent)
                self.assertNotIn("memories", answer)
                self.assertNotIn("records", answer)
        self.assertEqual(assistant.ask_text(self.state, "What can you do?")["code"], "capabilities")
        self.assertEqual(assistant.ask_text(self.state, "आप क्या कर सकते हैं?")["code"], "capabilities")
        self.assertEqual(self.resolve("guidance", topic="share_records")["code"], "guidance")
        self.assertFalse(self.state["insurance_shared"])

    def test_semantic_topic_and_followup_reuse_existing_evidence_checks(self):
        self.assertEqual(self.resolve("memory", topic="property-papers")["memories"][0]["id"], "property-papers")
        self.assertEqual(self.resolve("electricity")["code"], "clarify")
        self.assertEqual(self.resolve("electricity", flat="old")["code"], "unconfirmed")
        self.assertEqual(self.resolve("electricity", flat="new")["code"], "paid")
        self.assertEqual([item["id"] for item in self.resolve("insurance_card")["cards"]], ["expired"])
        self.assertEqual(self.resolve("broadband")["code"], "utility_unlinked")

    def test_archive_search_returns_only_visible_specific_matches(self):
        self.state["person"] = "mother"
        memories.save(self.state, None, "বারান্দার আলো", "বারান্দার আলো রাত নয়টায় বন্ধ করো।", "Routines", True)
        visible = self.resolve("memory", query="বারান্দার আলো")
        self.assertEqual(visible["memories"][0]["title"], "বারান্দার আলো")
        self.assertEqual(self.resolve("memory", topic="spare-key")["code"], "memory_missing")
        self.assertEqual(self.resolve("memory", query="chimney cleaning instructions")["code"], "memory_missing")
        self.assertEqual(self.resolve("memory", query="solar inverter warranty certificate")["code"], "memory_missing")

    def test_spoken_agent_prepares_actions_and_respects_each_members_scope(self):
        memory = assistant.ask_text(self.state, "Remember that the spare key is in the top drawer.")
        self.assertEqual(memory["destination"], "new_memory")
        self.assertEqual(memory["memory_draft"]["body"], "the spare key is in the top drawer")
        self.assertNotIn("memories", self.state)
        prompt = "Assign Meera to book the purifier service."
        self.assertEqual(assistant.ask_text(self.state, prompt)["code"], "assignment_access")
        self.state["person"] = "admin"
        assignment = assistant.ask_text(self.state, prompt)
        self.assertEqual(assignment["assignment_draft"]["recipient"], "mother")
        self.assertEqual(assignment["assignment_draft"]["title"], "book the purifier service")
        self.assertEqual(family.responsibilities(self.state), [])
        family.assign(self.state, "mother", "Book the purifier service", "")
        self.assertNotIn("Book the purifier service", assistant.ask_text(self.state, "What do I need to do today?")["lines"])
        self.state["person"] = "mother"
        summary = assistant.ask_text(self.state, "What do I need to do today?")
        self.assertEqual(summary["code"], "today")
        self.assertIn("Book the purifier service", summary["lines"])
        self.assertEqual(assistant.ask_text(self.state, "Link a card")["destination"], "link_account")
