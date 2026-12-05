alias Bastion.{Instances, Nodes, Repo}
alias Bastion.Nodes.Operation
dir = System.fetch_env!("TRANSPORT_FIXTURE_DIR")
port = System.fetch_env!("PORT")
parent = self()

:telemetry.attach_many(
  "refactor4-wire",
  [[:phoenix, :channel_joined], [:phoenix, :channel_handled_in]],
  fn
    [:phoenix, :channel_joined], _, meta, receiver -> send(receiver, {:joined, meta})
    [:phoenix, :channel_handled_in], _, meta, receiver -> send(receiver, {:handled, meta})
  end,
  parent
)

{:ok, node, token} = Nodes.create_node("Local wire fixture")
agent_id = Ecto.UUID.generate()
instance_id = Ecto.UUID.generate()

{:ok, place} =
  Nodes.prepare_instance(node.id, instance_id, "Fixture", %{}, "refactor4-fixture", 18080)

place |> Ecto.Changeset.change(state: "active") |> Repo.update!()

File.write!(
  Path.join(dir, "enrollment.json"),
  Jason.encode!(%{
    node_id: node.id,
    token: token,
    agent_id: agent_id,
    instance_id: instance_id,
    port: port,
    project_name: place.project_name,
    placement_revision: place.revision
  })
)

wait = fn predicate ->
  Enum.reduce_while(1..250, nil, fn _, _ ->
    case predicate.() do
      nil ->
        Process.sleep(40)
        {:cont, nil}

      result ->
        {:halt, result}
    end
  end) || raise("transport fixture timed out")
end

legacy =
  wait.(fn ->
    instance = Instances.get_instance(agent_id)

    if instance && instance.status["containers"] &&
         MapSet.member?(BastionWeb.Presence.online_ids(), agent_id), do: instance
  end)

wait.(fn ->
  if Nodes.get_node(node.id).sampled_at, do: true
end)

{:ok, legacy_command} = Instances.send_command(legacy, "restart", %{}, "refactor4-fixture")
{:ok, operation} = Nodes.queue(instance_id, "start", "refactor4-fixture")

%{status: "ok"} =
  legacy_entry =
  wait.(fn ->
    Enum.find(
      Instances.list_commands(agent_id),
      &(&1.id == legacy_command.id && &1.status in ["ok", "error"])
    )
  end)

%{status: "ok", progress: %{"stage" => "executing"}, result: %{"status" => "running"}} =
  node_entry =
  wait.(fn ->
    row = Repo.get!(Operation, operation.id)
    if row.status in ["ok", "error", "unknown"], do: row
  end)

%{"operation_id" => dropped_id} =
  Jason.decode!(File.read!(Path.join(dir, "disconnected.json")))

^dropped_id = operation.id

IO.puts(
  "BASTION " <>
    Jason.encode!(%{
      agent: Map.take(legacy_entry, [:id, :status, :output, :requested_by]),
      node: Map.take(node_entry, [:id, :status, :progress, :result, :requested_by]),
      agent_version: legacy.agent_version,
      node_version: Nodes.get_node(node.id).version,
      node_command: Nodes.command_payload(operation)
    })
)

File.write!(
  Path.join(dir, "result.json"),
  Jason.encode!(%{agent: legacy_entry.id, node: node_entry.id})
)

Process.sleep(100)
messages = Process.info(self(), :messages) |> elem(1)

for {kind, meta} <- messages,
    meta.socket.topic in ["instance:" <> agent_id, "node:" <> node.id] do
  data =
    case {kind, meta[:event]} do
      {:joined, _} ->
        Map.take(meta.params, ["agent_version", "capabilities", "protocol_version"])

      {:handled, "heartbeat"} ->
        Map.take(meta.params, ["version", "sampled_at", "sample_id", "running"])

      {:handled, _} ->
        Map.take(meta.params, [
          "id",
          "operation_id",
          "status",
          "ok",
          "progress",
          "registry_revision"
        ])
    end

  IO.puts(
    "WIRE " <>
      Jason.encode!(%{topic: meta.socket.topic, event: meta[:event] || "phx_join", params: data})
  )
end
