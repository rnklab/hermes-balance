# Adapted from bruceleroyjr/hermes-watch (MIT), stt/stt_worker.py.
# Copyright (c) 2026 bruceleroyjr. See LICENSE-zepp-opus.
"""Container handling for Zepp recorder Opus packets."""

import struct

RATE = 16000


def split_packets(data):
    """Packets of the opus_demo layout, or None if the data isn't that layout.
    An incomplete last packet (recording cut off mid-write) is dropped."""
    packets, pos = [], 0
    while pos + 8 <= len(data):
        (n,) = struct.unpack_from(">I", data, pos)
        if not 1 <= n <= 1275:
            return None
        if pos + 8 + n > len(data):
            break
        packets.append(data[pos + 8:pos + 8 + n])
        pos += 8 + n
    return packets or None


def packet_samples(p):
    """Samples at 48 kHz in one Opus packet (RFC 6716 3.1)."""
    cfg = p[0] >> 3
    if cfg < 12:
        frame = (480, 960, 1920, 2880)[cfg % 4]
    elif cfg < 16:
        frame = (480, 960)[cfg % 2]
    else:
        frame = (120, 240, 480, 960)[cfg % 4]
    code = p[0] & 3
    frames = 1 if code == 0 else 2 if code in (1, 2) else (p[1] & 0x3F if len(p) > 1 else 0)
    return frame * frames


_CRC = []
for _i in range(256):
    _r = _i << 24
    for _ in range(8):
        _r = ((_r << 1) ^ 0x04C11DB7) if _r & 0x80000000 else (_r << 1)
    _CRC.append(_r & 0xFFFFFFFF)


def _ogg_page(payload, granule, seq, flags):
    lacing = bytes([255] * (len(payload) // 255) + [len(payload) % 255])
    page = bytearray(struct.pack("<4sBBqIIIB", b"OggS", 0, flags, granule, 0x48574154, seq, 0,
                                 len(lacing)) + lacing + payload)
    crc = 0
    for b in page:
        crc = ((crc << 8) & 0xFFFFFFFF) ^ _CRC[((crc >> 24) ^ b) & 0xFF]
    struct.pack_into("<I", page, 22, crc)
    return bytes(page)


def to_ogg(packets):
    """Wrap Opus packets in an Ogg Opus stream (RFC 7845), one packet per page."""
    ch = 2 if packets[0][0] & 0x04 else 1
    head = struct.pack("<8sBBHIhB", b"OpusHead", 1, ch, 0, RATE, 0, 0)
    tags = b"OpusTags" + struct.pack("<I", 5) + b"watch" + struct.pack("<I", 0)
    out = [_ogg_page(head, 0, 0, 0x02), _ogg_page(tags, 0, 1, 0)]
    granule = 0
    for i, p in enumerate(packets):
        granule += packet_samples(p)
        out.append(_ogg_page(p, granule, i + 2, 0x04 if i == len(packets) - 1 else 0))
    return b"".join(out)
