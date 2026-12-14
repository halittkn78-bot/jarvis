// MediaRecorder kaydını (Android/Chrome: webm-opus, iPhone: mp4-aac) 16 kHz mono 16-bit WAV'a çevirir.
// Gemini'nin OpenAI uyumlu ucu ses girdisinde yalnızca wav/mp3 kabul eder; WAV her sağlayıcıda sorunsuz çalışır.
// Çözülemezse çağıran özgün kaydı olduğu gibi göndermeye devam eder.

const yaz = (v: DataView, at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };

/** Mono PCM örneklerinden (−1…1) WAV dosyası üretir. */
export function wavDosyasi(pcm: Float32Array, hz: number): Blob {
  const bytes = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(bytes);
  yaz(v, 0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); yaz(v, 8, 'WAVE');
  yaz(v, 12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, hz, true); v.setUint32(28, hz * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  yaz(v, 36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([bytes], { type: 'audio/wav' });
}

export async function wavaCevir(blob: Blob, hz = 16000): Promise<Blob> {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  try {
    const kayit = await ctx.decodeAudioData(await blob.arrayBuffer());
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(kayit.duration * hz)), hz);
    const kaynak = off.createBufferSource();
    kaynak.buffer = kayit;
    kaynak.connect(off.destination); // çok kanallı kayıt mono'ya indirgenir
    kaynak.start();
    const cikis = await off.startRendering();
    return wavDosyasi(cikis.getChannelData(0), hz);
  } finally {
    ctx.close().catch(() => {});
  }
}
