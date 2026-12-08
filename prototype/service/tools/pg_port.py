"""TCP relay: gives the host a local port to the PostgreSQL container without recreating it.

The database container atlas-pg-probe publishes no port. This script runs in a second container
on the same Docker network and relays 0.0.0.0:5432 (published only on 127.0.0.1 of the host)
to atlas-pg-probe:5432. Started by pg_port.sh; uses python from an image already on this PC.
"""
import asyncio

TARGET = ("atlas-pg-probe", 5432)


async def pump(reader, writer):
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except (ConnectionError, asyncio.CancelledError):
        pass
    finally:
        writer.close()


async def handle(reader, writer):
    try:
        up_reader, up_writer = await asyncio.open_connection(*TARGET)
    except OSError:
        writer.close()
        return
    await asyncio.gather(pump(reader, up_writer), pump(up_reader, writer))


async def main():
    server = await asyncio.start_server(handle, "0.0.0.0", 5432)
    async with server:
        await server.serve_forever()


asyncio.run(main())
