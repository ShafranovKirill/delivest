alias DelivestAgent.{Bastion, ComposeStub, FakeRunner}
dir = System.fetch_env!("TRANSPORT_FIXTURE_DIR")
agent_dir = Path.join(dir, "agent")
File.mkdir_p!(agent_dir)
%{"port" => port, "agent_id" => id} = Jason.decode!(File.read!(Path.join(dir, "enrollment.json")))
File.write!(Path.join(agent_dir, "instance_id"), id)
Application.put_env(:delivest_agent, :data_dir, agent_dir)
Application.put_env(:delivest_agent, :hosts, %{"api" => "agent-fixture.example"})
Application.put_env(:delivest_agent, :gateway_url, "http://127.0.0.1:1")
FakeRunner.stub_global(ComposeStub.runner(self(), agent_dir))
{:ok, _} = Bastion.start_link(%{url: "ws://127.0.0.1:" <> port, token: "test-agent-token"})

for _ <- 1..220, reduce: nil do
  _ ->
    Process.sleep(50)

    if File.exists?(Path.join(dir, "result.json")) do
      %{"agent" => command_id} = Jason.decode!(File.read!(Path.join(dir, "result.json")))

      journal =
        Path.join([
          agent_dir,
          "commands",
          Base.encode16(:crypto.hash(:sha256, command_id), case: :lower) <> ".json"
        ])

      %{"id" => ^command_id, "ok" => true, "state" => "complete", "action" => "restart"} =
        entry =
        Jason.decode!(File.read!(journal))

      IO.puts("AGENT_JOURNAL " <> Jason.encode!(Map.drop(entry, ["fingerprint"])))
      :erlang.halt(0)
    end
end

raise "Agent fixture timed out"
