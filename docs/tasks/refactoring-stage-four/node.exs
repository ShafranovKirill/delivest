defmodule FixtureNodeCompose do
  @services ~w(gateway server client postgres s3)
  def cmd("docker", ["compose" | args], _opts) do
    cond do
      "config" in args ->
        services =
          Map.new(@services, fn name ->
            {name,
             if(name == "gateway",
               do: %{"ports" => [%{"published" => 18080, "host_ip" => "127.0.0.1"}]},
               else: %{}
             )}
          end)

        {Jason.encode!(%{"services" => services}), 0}

      "up" in args ->
        File.write!(
          Path.join(System.fetch_env!("TRANSPORT_FIXTURE_DIR"), "node/command-executions"),
          "1\n",
          [:append]
        )

        {"", 0}

      "ps" in args ->
        {Jason.encode!(Enum.map(@services, &%{"Service" => &1, "State" => "running"})), 0}

      "Delivest.Release.export_mobile_registry()" in args ->
        {"DELIVEST_MOBILE_REGISTRY={\"registry_revision\":1,\"applications\":[]}", 0}

      true ->
        {"", 0}
    end
  end

  def cmd("docker", _, _), do: {"", 0}
  def cmd("df", _), do: {"", 1}
  def cmd(_, _), do: {"", 1}
end

dir = System.fetch_env!("TRANSPORT_FIXTURE_DIR")
node_dir = Path.join(dir, "node")
File.mkdir_p!(node_dir)
fixture = Jason.decode!(File.read!(Path.join(dir, "enrollment.json")))
Application.put_env(:delivest_node, :state_dir, node_dir)
Application.put_env(:delivest_node, :runner, FixtureNodeCompose)
Application.put_env(:delivest_node, :registration_token, fixture["token"])

Application.put_env(
  :delivest_node,
  :bastion_url,
  "http://127.0.0.1:" <> File.read!(Path.join(dir, "proxy-port"))
)

compose = Path.join(node_dir, "docker-compose.yml")
File.write!(compose, "services: {}\n")
{:ok, _} = Application.ensure_all_started(:delivest_node)

{:ok, _} =
  DelivestNode.Registry.put(%{
    instance_id: fixture["instance_id"],
    project_name: fixture["project_name"],
    project_dir: node_dir,
    compose_files: [compose],
    gateway_port: 18080,
    placement_revision: fixture["placement_revision"]
  })

for _ <- 1..220, reduce: nil do
  _ ->
    Process.sleep(50)

    if File.exists?(Path.join(dir, "result.json")) do
      %{"node" => operation_id} = Jason.decode!(File.read!(Path.join(dir, "result.json")))

      journal =
        Path.join([
          node_dir,
          "operations",
          Base.encode16(:crypto.hash(:sha256, operation_id), case: :lower) <> ".json"
        ])

      %{
        "operation_id" => ^operation_id,
        "status" => "ok",
        "state" => "complete",
        "action" => "start"
      } =
        entry =
        Jason.decode!(File.read!(journal))

      dropped = Jason.decode!(File.read!(Path.join(dir, "disconnected.json")))
      %{"operation_id" => ^operation_id, "status" => "ok", "result" => result} = dropped
      ^result = entry["result"]
      "1" = node_dir |> Path.join("command-executions") |> File.read!() |> String.trim()
      IO.puts("NODE_JOURNAL " <> Jason.encode!(Map.drop(entry, ["fingerprint"])))
      :erlang.halt(0)
    end
end

raise "Node fixture timed out"
