grant usage on schema private to authenticated;
grant execute on function private.user_conversation_ids() to authenticated;
grant execute on function private.conversation_participant_ids(uuid) to authenticated;
revoke execute on function private.user_conversation_ids() from anon;
revoke execute on function private.conversation_participant_ids(uuid) from anon;
