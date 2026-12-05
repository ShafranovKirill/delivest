# Run in MIX_ENV=test on the same dedicated partition before and after switching server SHA.
import Ecto.Query
import Delivest.Factory
import Delivest.OrderFixtures

alias Delivest.Events
alias Delivest.Events.{DeliverWorker, Delivery, Event}
alias Delivest.Integrations.Yookassa
alias Delivest.Payments
alias Delivest.Payments.Payment
alias Delivest.Repo

unless Mix.env() == :test and System.get_env("MIX_TEST_PARTITION") == "_refactor4_queue" do
  raise "queue fixture requires MIX_ENV=test MIX_TEST_PARTITION=_refactor4_queue"
end

Ecto.Adapters.SQL.Sandbox.unboxed_run(Repo, fn ->
  case System.argv() do
    ["enqueue", path] ->
      suffix = Ecto.UUID.generate() |> String.split("-") |> hd()

      branch =
        insert(:branch, name: "Queue #{suffix}", slug: "queue-#{suffix}", code: "Q#{suffix}")

      order =
        branch.id
        |> order_fixture(price: 30_000)
        |> Ecto.Changeset.change(status: :accepted)
        |> Repo.update!()

      [payment] = Payments.list(order.id)

      payment
      |> Ecto.Changeset.change(
        method: :online,
        status: :authorized,
        provider: "yookassa",
        external_id: "queue-#{suffix}"
      )
      |> Repo.update!()

      if Repo.aggregate(Yookassa.Settings, :count) == 0 do
        Repo.insert!(%Yookassa.Settings{
          shop_id: "1",
          secret_key: "local-fixture-only",
          webhook_token: "local-fixture-only"
        })
      end

      {:ok, event} =
        Events.record("order.status_changed", order, %{"to" => "accepted"}, nil)

      # A preceding synthetic order.created event must not block this acceptance event.
      from(delivery in Delivery,
        join: prior in Event,
        on: delivery.event_id == prior.id,
        where: prior.aggregate_id == ^order.id and prior.sequence < ^event.sequence
      )
      |> Repo.update_all(set: [status: "delivered"])

      job =
        from(job in Oban.Job,
          where:
            fragment("?->>'event_id'", job.args) == ^event.id and
              fragment("?->>'subscriber'", job.args) == "payments"
        )
        |> Repo.one!()

      File.write!(path, Jason.encode!(%{job: job.id, event: event.id, payment: payment.id}))
      IO.puts("ENQUEUED " <> File.read!(path))

    ["deliver", path] ->
      %{"job" => job_id, "event" => event_id, "payment" => payment_id} =
        path |> File.read!() |> Jason.decode!()

      expected_key = payment_id <> ":capture"
      payment = Repo.get!(Payment, payment_id)
      :authorized = payment.status
      job = Repo.get!(Oban.Job, job_id)
      %{"event_id" => ^event_id, "subscriber" => "payments"} = job.args
      "payments" = job.queue
      %{value: value, currency: currency} = Yookassa.Api.amount(payment.amount)

      Req.Test.stub(Delivest.HTTP.Client, fn conn ->
        send(
          self(),
          {:provider_call, conn.method, Plug.Conn.get_req_header(conn, "idempotence-key")}
        )

        Req.Test.json(conn, %{
          "id" => payment.external_id,
          "status" => "succeeded",
          "amount" => %{"value" => value, "currency" => currency}
        })
      end)

      :ok = DeliverWorker.perform(%{job | attempt: 1})
      :ok = DeliverWorker.perform(%{job | attempt: 2})
      :paid = Repo.reload!(payment).status

      %Delivery{status: "delivered"} =
        Repo.get_by!(Delivery, event_id: event_id, subscriber: "payments")

      receive do
        {:provider_call, "POST", [^expected_key]} -> :ok
      after
        0 -> raise "capture did not use the original payment key"
      end

      receive do
        {:provider_call, method, _} -> raise "duplicate provider call: #{method}"
      after
        0 -> :ok
      end

      IO.puts("DELIVERED job=#{job_id} event=#{event_id} provider_calls=1")

    ["verify-delivered", path] ->
      %{"job" => job_id, "event" => event_id, "payment" => payment_id} =
        path |> File.read!() |> Jason.decode!()

      %Payment{status: :paid} = Repo.get!(Payment, payment_id)

      %Delivery{status: "delivered"} =
        Repo.get_by!(Delivery, event_id: event_id, subscriber: "payments")

      %{rows: [[true]]} =
        Repo.query!(
          "SELECT finished_at IS NOT NULL FROM payment_capture_attempts WHERE payment_id = $1",
          [Ecto.UUID.dump!(payment_id)]
        )

      :ok = DeliverWorker.perform(Repo.get!(Oban.Job, job_id))
      IO.puts("ROLLBACK_READ job=#{job_id} event=#{event_id} provider_calls=0")
  end
end)
