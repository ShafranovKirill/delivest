"""Loopback fixture that drops Node's first result frame after its journal commit."""

import asyncio
import json
import sys
from pathlib import Path


async def relay(reader, writer):
    while data := await reader.read(65536):
        writer.write(data)
        await writer.drain()


async def client_frames(reader, writer, directory):
    while True:
        header = await reader.readexactly(2)
        size = header[1] & 127
        extended = await reader.readexactly({126: 2, 127: 8}.get(size, 0))
        if extended:
            size = int.from_bytes(extended, "big")
        mask = await reader.readexactly(4) if header[1] & 128 else b""
        payload = await reader.readexactly(size)
        marker = directory / "disconnected.json"

        if header[0] & 15 == 1 and mask and not marker.exists():
            frame = json.loads(bytes(value ^ mask[index % 4] for index, value in enumerate(payload)))
            if isinstance(frame, list) and len(frame) == 5 and frame[3] == "command_result":
                marker.write_text(json.dumps(frame[4]))
                return

        writer.write(header + extended + mask + payload)
        await writer.drain()


async def proxy(directory, upstream_port):
    async def handle(reader, writer):
        upstream_reader, upstream_writer = await asyncio.open_connection("127.0.0.1", upstream_port)
        try:
            headers = await reader.readuntil(b"\r\n\r\n")
            upstream_writer.write(headers)
            await upstream_writer.drain()
            websocket = b"upgrade: websocket" in headers.lower()
            outgoing = (
                client_frames(reader, upstream_writer, directory)
                if websocket
                else relay(reader, upstream_writer)
            )
            streams = [
                asyncio.create_task(outgoing),
                asyncio.create_task(relay(upstream_reader, writer)),
            ]
            await asyncio.wait(streams, return_when=asyncio.FIRST_COMPLETED)
            for stream in streams:
                stream.cancel()
            results = await asyncio.gather(*streams, return_exceptions=True)
            for result in results:
                if isinstance(result, Exception) and not isinstance(
                    result, (asyncio.IncompleteReadError, ConnectionError)
                ):
                    raise result
        finally:
            writer.close()
            upstream_writer.close()
            await asyncio.gather(
                writer.wait_closed(), upstream_writer.wait_closed(), return_exceptions=True
            )

    async with await asyncio.start_server(handle, "127.0.0.1", 0) as server:
        (directory / "proxy-port").write_text(str(server.sockets[0].getsockname()[1]))
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(proxy(Path(sys.argv[1]), int(sys.argv[2])))
