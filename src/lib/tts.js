const MAX_CHARS = 2400; // safe margin under 2500

export function chunkText(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= MAX_CHARS) return [trimmed];

  const chunks = [];
  let remaining = trimmed;

  while (remaining.length > 0) {
    if (remaining.length <= MAX_CHARS) {
      chunks.push(remaining.trim());
      break;
    }
    // Try to split at sentence boundary, then newline, then space
    let cut = -1;
    const window = remaining.slice(0, MAX_CHARS);
    // sentence enders
    for (const sep of ['। ', '. ', '? ', '! ', '।\n', '.\n', '?\n', '!\n', '\n\n', '\n', ' ']) {
      const idx = window.lastIndexOf(sep);
      if (idx > MAX_CHARS * 0.4) { cut = idx + sep.length; break; }
    }
    if (cut === -1) cut = MAX_CHARS;
    const piece = remaining.slice(0, cut).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(cut).trim();
  }
  return chunks.filter(Boolean);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function uint8ArrayToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
}

// Merge multiple WAV files (base64) into a single WAV base64
export function mergeWavBase64(base64List) {
  if (base64List.length === 1) return base64List[0];
  const arrays = base64List.map(base64ToUint8Array);

  // Parse first WAV header to get format info
  const first = arrays[0];
  const firstView = new DataView(first.buffer, first.byteOffset, first.byteLength);
  // Find 'data' chunk
  function findDataChunk(arr) {
    const view = new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
    let offset = 12; // skip RIFF header
    while (offset < arr.length - 8) {
      const id = String.fromCharCode(arr[offset], arr[offset+1], arr[offset+2], arr[offset+3]);
      const size = view.getUint32(offset + 4, true);
      if (id === 'data') return { dataOffset: offset + 8, dataSize: size };
      offset += 8 + size + (size % 2); // chunks are word-aligned
    }
    // fallback: assume standard 44-byte header
    return { dataOffset: 44, dataSize: arr.length - 44 };
  }

  const firstData = findDataChunk(first);
  const headerSize = firstData.dataOffset;
  const header = first.slice(0, headerSize);

  // Collect PCM data from all
  let totalPcmSize = 0;
  const pcmParts = [];
  for (const arr of arrays) {
    const d = findDataChunk(arr);
    const pcm = arr.slice(d.dataOffset, d.dataOffset + d.dataSize);
    pcmParts.push(pcm);
    totalPcmSize += pcm.length;
  }

  const out = new Uint8Array(headerSize + totalPcmSize);
  out.set(header, 0);
  let pos = headerSize;
  for (const pcm of pcmParts) { out.set(pcm, pos); pos += pcm.length; }

  // Patch sizes in header
  const outView = new DataView(out.buffer);
  // RIFF chunk size = file size - 8
  outView.setUint32(4, out.length - 8, true);
  // data chunk size
  // find data subchunk position in header
  let offset = 12;
  while (offset < headerSize - 8) {
    const id = String.fromCharCode(out[offset], out[offset+1], out[offset+2], out[offset+3]);
    const size = outView.getUint32(offset + 4, true);
    if (id === 'data') {
      outView.setUint32(offset + 4, totalPcmSize, true);
      break;
    }
    offset += 8 + size + (size % 2);
  }

  return uint8ArrayToBase64(out);
}

// For non-wav formats, naive concatenation (works reasonably for mp3/aac)
export function concatBase64(base64List) {
  if (base64List.length === 1) return base64List[0];
  const arrays = base64List.map(base64ToUint8Array);
  const total = arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const a of arrays) { out.set(a, pos); pos += a.length; }
  return uint8ArrayToBase64(out);
}

export function mergeAudioBase64(base64List, codec) {
  if (!base64List || base64List.length === 0) return '';
  if (codec === 'wav' || codec === 'linear16') return mergeWavBase64(base64List);
  return concatBase64(base64List);
}

export function mimeForCodec(codec) {
  const map = {
    wav: 'audio/wav',
    mp3: 'audio/mpeg',
    aac: 'audio/aac',
    flac: 'audio/flac',
    opus: 'audio/ogg',
    linear16: 'audio/wav', // we'll wrap? actually linear16 is raw pcm; safer to label
    mulaw: 'audio/basic',
    alaw: 'audio/basic',
  };
  return map[codec] || 'audio/octet-stream';
}

export function extForCodec(codec) {
  const map = { wav: 'wav', mp3: 'mp3', aac: 'aac', flac: 'flac', opus: 'opus', linear16: 'pcm', mulaw: 'mulaw', alaw: 'alaw' };
  return map[codec] || 'bin';
}

export async function synthesize({ text, apiKey, ...params }, onProgress) {
  const chunks = chunkText(text);
  if (chunks.length === 0) throw new Error('Please enter some text to speak.');
  if (!apiKey) throw new Error('Missing API key. Open Settings and add your Sarvam AI API key.');

  const audios = [];
  for (let i = 0; i < chunks.length; i++) {
    if (onProgress) onProgress({ current: i + 1, total: chunks.length });
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        text: chunks[i],
        ...params,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || data?.message || `Request failed (${res.status})`;
      throw new Error(msg);
    }
    const audio = data?.audios?.[0];
    if (!audio) throw new Error('No audio returned from API.');
    audios.push(audio);
  }

  const merged = mergeAudioBase64(audios, params.output_audio_codec || 'wav');
  return { audioBase64: merged, chunks: audios.length, chars: text.length };
}

export function base64ToBlob(base64, mime) {
  const bytes = base64ToUint8Array(base64);
  return new Blob([bytes], { type: mime });
}
