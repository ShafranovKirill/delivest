# A dependency-free, syntax-level inventory. It deliberately does not execute project code.
# Usage: elixir scripts/ddd_server.exs SERVER_ROOT | elixir scripts/ddd_server.exs --selftest
defmodule DddServer do
  @roots ["lib", "config", "priv/repo/migrations"]
  @writes ~w(insert insert! insert_all insert_all! update update! update_all update_all! delete delete! delete_all delete_all! insert_or_update insert_or_update! transact transact! run)
  @reads ~w(all one one! get get! get_by get_by! aggregate exists? preload stream query query!)
  @effects ~w(request request! get post put patch delete send send! publish broadcast broadcast! dispatch deliver deliver! push push!)
  @entries ~w(get post put patch delete options forward resources live live_session socket channel plug worker perform handle_event handle_info handle_call handle_cast)

  def main(["--selftest"]) do
    fixture = """
    defmodule Delivest.Fixture do
      alias Delivest.Payments.Payment, as: Pay
      alias Delivest.{Oms, Payments}
      import Delivest.Payments, only: [capture: 1]
      def command(arg) do
        Delivest.Repo.update_all(Pay, set: [state: arg])
        Delivest.Payments.capture(arg)
        Delivest.Payments.capture(:second)
        Ecto.Adapters.SQL.query!(Delivest.Repo, "UPDATE order_payments SET state = $1", [arg])
        apply(Delivest.Payments, :capture, [arg])
        Delivest.Payments.capture(arg) |> Delivest.Payments.audit()
        &Delivest.Payments.capture/1
        capture(arg)
        Delivest.Facade.execute(arg)
        Oms.create(arg)
      end
      defmodule Nested do
        def run, do: Delivest.Repo.insert!(%Pay{})
      end
    end
    """

    records = scan_source(fixture, "lib/fixture.ex")
    assert(Enum.count(records, &(&1["target"] == "Delivest.Payments.capture/1")) >= 3, "second call collapsed")
    assert(Enum.any?(records, &(&1["module"] == "Delivest.Fixture.Nested")), "nested module lost")
    assert(Enum.any?(records, &(&1["kind"] == "sql_write")), "SQL write lost")
    assert(Enum.any?(records, &(&1["kind"] == "dynamic_call")), "dynamic call lost")
    assert(Enum.any?(records, &(&1["kind"] == "write")), "Repo write lost")
    assert(Enum.any?(records, &(&1["kind"] == "capture")), "capture lost")
    assert(Enum.any?(records, &(&1["kind"] == "pipe")), "pipe lost")
    assert(Enum.any?(records, &(&1["target"] == "Delivest.Payments.audit/1")), "pipe target lost")
    assert(Enum.any?(records, &(&1["target"] == "Delivest.Facade.execute/1")), "facade command lost")
    assert(Enum.any?(records, &(&1["kind"] == "imported_call")), "import call lost")
    assert(Enum.any?(records, &(&1["target"] == "Delivest.Oms.create/1")), "group alias lost")
    config = scan_source("import Config\nconfig :delivest, workers: [Delivest.Worker]", "config/test.exs")
    assert(Enum.any?(config, &(&1["kind"] == "config_worker" and &1["target"] == "Delivest.Worker")), "worker config lost")
    events = scan_source("""
    import Config
    config :delivest,
      event_subscribers: [Delivest.Payments.OrderSubscriber, Delivest.Fiscal.OrderSubscriber],
      event_delivery_replay: Delivest.Oms.Orders.Notifier
    """, "config/events.exs")
    registrations = events |> Enum.filter(&(&1["kind"] == "registration")) |> Enum.map(& &1["target"]) |> MapSet.new()
    expected = MapSet.new(["Delivest.Payments.OrderSubscriber", "Delivest.Fiscal.OrderSubscriber", "Delivest.Oms.Orders.Notifier"])
    assert(registrations == expected, "event registration target lost or conflated")
    ports = scan_source("""
    import Config
    config :delivest, http_journal: Delivest.Integrations.Journal
    config :delivest, http_journal: Delivest.Unexpected
    config :delivest, maintenance_release: Delivest.Release
    """, "config/ports.exs")
    assert(for(%{"kind" => "registration", "target" => target} <- ports, do: target) ==
      ["Delivest.Integrations.Journal", "Delivest.Unexpected", "Delivest.Release"], "technical registration lost")
    empty_events = scan_source("import Config\nconfig :delivest, event_subscribers: []", "config/empty_events.exs")
    assert(Enum.all?(empty_events, &(&1["kind"] != "registration")), "empty event registration invented")
    nested = scan_source("""
    import Config
    config :delivest,
      background_tasks: %{"analytics" => %{handler: Delivest.Analytics.Refresh}},
      maintenance_tasks: [%{worker: Delivest.Maintenance.Cleanup}],
      notification_sources: %{push: {Delivest.Push.Source, Delivest.Push.Fallback}}
    """, "config/nested.exs")
    nested_targets = for %{"kind" => "registration", "target" => target} <- nested, do: target
    assert(MapSet.new(nested_targets) == MapSet.new(["Delivest.Analytics.Refresh", "Delivest.Maintenance.Cleanup",
      "Delivest.Push.Source", "Delivest.Push.Fallback"]), "nested registration targets lost")
    replaced = scan_source("""
    import Config
    config :delivest,
      background_tasks: %{"analytics" => %{handler: Delivest.Analytics.Other}},
      maintenance_tasks: [%{worker: Delivest.Maintenance.Other}],
      notification_sources: %{push: {Delivest.Push.Other, Delivest.Push.Fallback}}
    """, "config/nested.exs")
    replacement_targets = for %{"kind" => "registration", "target" => target} <- replaced, do: target
    assert(MapSet.new(nested_targets) != MapSet.new(replacement_targets), "nested replacement conflated")
    IO.puts("ddd_server selftest ok")
  end

  def main([root]) do
    for sub <- @roots, ext <- ["ex", "exs"], path <- Path.wildcard(Path.join([root, sub, "**", "*.#{ext}"])) |> Enum.sort() do
      rel = Path.relative_to(path, root)
      File.read!(path) |> scan_source(rel) |> Enum.each(&(IO.puts(json(&1))))
    end
    for path <- Path.wildcard(Path.join([root, "lib", "**", "*.heex"])) |> Enum.sort() do
      rel = Path.relative_to(path, root)
      source = File.read!(path)
      IO.puts(json(%{"path" => rel, "line" => 1, "module" => nil, "function" => nil,
        "arity" => nil, "kind" => "template", "target" => "HEEx", "evidence" => "external template",
        "fingerprint" => :crypto.hash(:sha256, source) |> Base.encode16(case: :lower)}))
    end
  end

  def main(_), do: raise("usage: elixir scripts/ddd_server.exs SERVER_ROOT | --selftest")

  def scan_source(source, path) do
    case Code.string_to_quoted(source, columns: true, token_metadata: true) do
      {:ok, ast} -> walk(ast, %{path: path, module: nil, function: nil, arity: nil, aliases: %{}, imports: []})
      {:error, reason} -> raise "cannot parse #{path}: #{inspect(reason)}"
    end
  end

  defp walk({:__block__, _, nodes}, ctx), do: walk_children(nodes, ctx)

  defp walk({:defmodule, meta, [name, [do: body]]}, ctx) do
    raw = module_name(name, ctx)
    module = if ctx.module && not String.starts_with?(raw, "Delivest") && not String.starts_with?(raw, "Elixir."), do: ctx.module <> "." <> raw, else: raw
    own = record(ctx, meta, "module", module, name)
    [own | walk(body, %{ctx | module: module, function: nil, arity: nil})]
  end

  defp walk({:alias, meta, args} = ast, ctx) when is_list(args) do
    record = record(ctx, meta, "alias", Enum.map_join(args, ",", &module_name(&1, ctx)), ast)
    [record]
  end

  defp walk({:import, meta, [target | _]} = ast, ctx), do: [record(ctx, meta, "import", module_name(target, ctx), ast)]

  defp walk({kind, meta, [head, body]}, ctx) when kind in [:def, :defp, :defmacro, :defmacrop] do
    {name, args} = function_head(head)
    arity = length(args)
    child = %{ctx | function: to_string(name), arity: arity}
    visibility = if kind in [:defp, :defmacrop], do: "private", else: "public"
    [record(child, meta, "definition_#{visibility}", "#{name}/#{arity}", head) | walk(body, child)]
  end

  defp walk({:defdelegate, meta, [head | opts]} = ast, ctx) do
    {name, args} = function_head(head)
    to = Keyword.get(List.flatten(opts), :to)
    [record(ctx, meta, "delegation", "#{module_name(to, ctx)}.#{name}/#{length(args)}", ast)]
  end

  defp walk({:schema, meta, [table, [do: body]]} = ast, ctx) do
    [record(ctx, meta, "schema", literal(table), ast) | walk(body, ctx)]
  end

  defp walk({:|>, meta, [left, right]} = ast, ctx) do
    marker = record(ctx, meta, "pipe", render(right), right)
    expanded = try do
      Macro.pipe(left, right, 0)
    rescue
      ArgumentError -> nil
    end
    if expanded, do: [marker | walk(expanded, ctx)], else: [record(ctx, meta, "dynamic_call", "unsupported_pipe", ast) | walk(left, ctx) ++ walk(right, ctx)]
  end

  defp walk({:config, meta, args} = ast, ctx) when is_list(args) do
    configured = for list <- args, is_list(list), {key, value} <- list, key in [:workers, :worker, :queues], target <- aliases_in(value, ctx) do
      record(ctx, meta, "config_worker", target, {key, meta, [value]})
    end
    registrations = for list <- args, is_list(list), {key, value} <- list,
                        key in [:event_subscribers, :event_delivery_replay, :http_journal, :http_journal_mask,
                                :catalog_channels, :stops_channels, :integration_endpoint, :integration_seo_origin,
                                :integration_advertising_destination, :integration_gettext_backend, :maintenance_release,
                                :background_tasks, :maintenance_tasks, :background_feature_disabled_handlers,
                                :maintenance_branch_eligibility, :attribution_provider,
                                :segments_policy_impact, :notification_sources],
                        target <- aliases_in(value, ctx) do
      record(ctx, meta, "registration", target, {key, meta, [value]})
    end
    [record(ctx, meta, "config", "config/#{length(args)}", ast) | configured ++ registrations ++ walk_children(args, ctx)]
  end

  defp walk({:&, meta, [{:/, _, [{{:., _, [receiver, fun]}, _, []}, arity]}]} = ast, ctx) when is_atom(fun) and is_integer(arity) do
    [record(ctx, meta, "capture", "#{module_name(receiver, ctx)}.#{fun}/#{arity}", ast) | walk(receiver, ctx)]
  end
  defp walk({:sigil_H, meta, _} = ast, ctx), do: [record(ctx, meta, "template", "HEEx", ast)]

  defp walk({name, meta, args} = ast, ctx) when name in [:field, :belongs_to, :has_one, :has_many, :many_to_many, :embeds_one, :embeds_many] and is_list(args) do
    kind = if name == :field, do: "field", else: "association"
    [record(ctx, meta, kind, "#{name}:#{literal(List.first(args))}", ast) | walk_children(args, ctx)]
  end

  defp walk({{:., _, [receiver, fun]}, meta, args} = ast, ctx) when is_atom(fun) and is_list(args) do
    target = "#{module_name(receiver, ctx)}.#{fun}/#{length(args)}"
    kind = classify(receiver, fun, args, ctx)
    own = if kind, do: [record(ctx, meta, kind, target, ast)], else: []
    own ++ walk(receiver, ctx) ++ walk_children(args, ctx)
  end

  defp walk({name, meta, args} = ast, ctx) when is_atom(name) and is_list(args) do
    kind = cond do
      Atom.to_string(name) in @entries -> "entry"
      name in [:apply, :apply!, :function_exported?] -> "dynamic_call"
      name in [:use, :require] -> "registration"
      name in [:send, :broadcast, :broadcast!, :publish] -> "event"
      name in [:worker, :start_link, :child_spec] -> "registration"
      name in [:execute, :fragment] -> sql_kind(args)
      name in [:insert, :update, :delete, :insert_all, :update_all, :delete_all] -> "write"
      ctx.imports != [] and not Macro.special_form?(name, length(args)) and not function_exported?(Kernel, name, length(args)) and name not in [:|>, :<-, :=, :&, :., :{}, :%, :__block__] -> "imported_call"
      true -> nil
    end
    own = if kind, do: [record(ctx, meta, kind, "#{name}/#{length(args)}", ast)], else: []
    own ++ walk_children(args, ctx)
  end

  defp walk(node, ctx) when is_list(node), do: walk_children(node, ctx)
  defp walk({left, right}, ctx), do: walk(left, ctx) ++ walk(right, ctx)
  defp walk({_, _, args}, ctx) when is_list(args), do: walk_children(args, ctx)
  defp walk(_, _), do: []

  defp walk_children(nodes, ctx) do
    Enum.reduce(nodes, {ctx, []}, fn node, {current, records} ->
      next = case node do
        {:alias, _, [target | opts]} ->
          expanded = alias_targets(target, current)
          as_name = Keyword.get(List.flatten(opts), :as)
          aliases = Enum.reduce(expanded, current.aliases, fn full, acc ->
            short = if as_name && length(expanded) == 1, do: render(as_name), else: full |> String.split(".") |> List.last()
            Map.put(acc, short, full)
          end)
          %{current | aliases: aliases}
        {:import, _, [target | _]} -> %{current | imports: [module_name(target, current) | current.imports]}
        _ -> current
      end
      {next, records ++ walk(node, current)}
    end) |> elem(1)
  end

  defp function_head({:when, _, [head | _]}), do: function_head(head)
  defp function_head({name, _, args}) when is_atom(name), do: {name, args || []}
  defp function_head({name, _, args}) when is_list(args), do: {render(name), args}
  defp function_head(other), do: {render(other), []}

  defp aliases_in({:__aliases__, _, _} = node, ctx), do: [module_name(node, ctx)]
  defp aliases_in({_, _, args}, ctx) when is_list(args), do: Enum.flat_map(args, &aliases_in(&1, ctx))
  defp aliases_in(nodes, ctx) when is_list(nodes), do: Enum.flat_map(nodes, &aliases_in(&1, ctx))
  defp aliases_in({left, right}, ctx), do: aliases_in(left, ctx) ++ aliases_in(right, ctx)
  defp aliases_in(_, _), do: []

  defp alias_targets({{:., _, [prefix, :{}]}, _, members}, ctx) do
    base = module_name(prefix, ctx)
    Enum.map(members, &(base <> "." <> module_name(&1, ctx)))
  end
  defp alias_targets(target, ctx), do: [module_name(target, ctx)]

  defp module_name(nil, _), do: "unresolved"
  defp module_name({:__aliases__, _, parts}, ctx) do
    raw = Enum.map_join(parts, ".", fn
      {:__MODULE__, _, _} -> ctx.module || "unresolved"
      part when is_atom(part) -> Atom.to_string(part)
      other -> render(other)
    end)
    [first | rest] = String.split(raw, ".")
    cond do
      first == "Elixir" -> Enum.join(rest, ".")
      Map.has_key?(ctx.aliases, first) -> Enum.join([ctx.aliases[first] | rest], ".")
      true -> raw
    end
  end
  defp module_name({:__MODULE__, _, _}, ctx), do: ctx.module || "unresolved"
  defp module_name(name, _) when is_atom(name), do: Atom.to_string(name)
  defp module_name(other, _), do: "dynamic:" <> render(other)

  defp classify(receiver, fun, args, ctx) do
    mod = module_name(receiver, ctx)
    name = Atom.to_string(fun)
    cond do
      mod == "Ecto.Adapters.SQL" and fun in [:query, :query!] -> sql_kind(Enum.drop(args, 1))
      String.ends_with?(mod, "Repo") and fun in [:query, :query!] -> sql_kind(Enum.drop(args, 0))
      String.ends_with?(mod, "Repo") and name in @writes -> "write"
      String.ends_with?(mod, "Repo") and name in @reads -> "read"
      mod == "Ecto.Multi" and name in @writes -> "write"
      mod in ["Oban", "Oban.Pro"] and name in ["insert", "insert!", "insert_all"] -> "registration"
      mod in ["Phoenix.PubSub", "Registry", "Ecto.Migrator"] -> "registration"
      name in ["broadcast", "broadcast!", "publish", "dispatch"] -> "event"
      name in @effects -> "effect"
      String.starts_with?(mod, "Delivest") or String.starts_with?(mod, "Elixir.Delivest") -> "command"
      String.starts_with?(mod, "dynamic:") -> "dynamic_call"
      true -> nil
    end
  end

  defp sql_kind(args) do
    sql = args |> Enum.find(&is_binary/1)
    cond do
      is_nil(sql) -> "sql_dynamic"
      Regex.match?(~r/\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|CREATE|DROP)\b/i, sql) -> "sql_write"
      true -> "sql_read"
    end
  end

  defp literal(value) when is_binary(value), do: value
  defp literal(value) when is_atom(value), do: Atom.to_string(value)
  defp literal(value), do: render(value)

  defp record(ctx, meta, kind, target, ast) do
    rendered = render(ast)
    evidence = String.slice(rendered, 0, 240)
    %{"path" => ctx.path, "line" => Keyword.get(meta, :line, 0), "module" => ctx.module,
      "function" => ctx.function, "arity" => ctx.arity, "kind" => kind,
      "target" => target, "evidence" => evidence,
      "fingerprint" => :crypto.hash(:sha256, rendered) |> Base.encode16(case: :lower)}
  end

  defp render(ast) do
    try do
      Macro.to_string(ast)
    rescue
      _ -> inspect(ast, limit: 30, printable_limit: 240)
    end
  end

  defp assert(true, _), do: :ok
  defp assert(false, message), do: raise(message)

  defp json(value), do: JSON.encode!(value)
end

DddServer.main(System.argv())
