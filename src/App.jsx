import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download, Play, Pause, Trash2, Settings, Library, Mic2,
  KeyRound, Loader2, Volume2, SlidersHorizontal,
  ChevronDown, Search, X, CheckCircle2, AlertCircle, ExternalLink,
  Clock, Sun, Moon, Check, ArrowLeft
} from 'lucide-react';
import { LANGUAGES, V4_VOICES, V3_VOICES, DEFAULTS } from './voices.js';
import { synthesize, base64ToBlob, mimeForCodec, extForCodec } from './lib/tts.js';
import { saveGeneration, listGenerations, deleteGeneration, clearGenerations, uid } from './lib/storage.js';

const STORAGE_KEY = 'theopenvoice_api_key';
const THEME_KEY = 'theopenvoice_theme';
const FORMAT_KEY = 'theopenvoice_format';

function loadFormat() {
  try { const v = localStorage.getItem(FORMAT_KEY); return (v === 'mp3' || v === 'wav') ? v : 'wav'; } catch { return 'wav'; }
}

function loadTheme() {
  try { return localStorage.getItem(THEME_KEY) || 'light'; } catch { return 'light'; }
}

function loadApiKey() {
  try { return localStorage.getItem(STORAGE_KEY) || localStorage.getItem('theopenlabs_api_key') || ''; } catch { return ''; }
}
function persistApiKey(v) {
  try { localStorage.setItem(STORAGE_KEY, v); } catch {}
}

function formatDate(ts) {
  const d = new Date(ts);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function downloadBase64(base64, codec, filename) {
  const mime = mimeForCodec(codec);
  const blob = base64ToBlob(base64, mime);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Slider({ label, hint, value, onChange, min, max, step, format }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
        <span className="label" style={{ marginBottom: 0 }}>{label}{hint && <span className="label-hint">{hint}</span>}</span>
        <span style={{ fontSize: 12, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{format ? format(value) : value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(parseFloat(e.target.value))} />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted-2)', marginTop: 4 }}>
        <span>{min}</span><span>{max}</span>
      </div>
    </div>
  );
}

function AudioPlayer({ base64, codec, label, compact }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [url, setUrl] = useState(null);

  useEffect(() => {
    if (!base64) { setUrl(null); return; }
    const blob = base64ToBlob(base64, mimeForCodec(codec));
    const u = URL.createObjectURL(blob);
    setUrl(u);
    setPlaying(false);
    setProgress(0);
    setDuration(0);
    return () => URL.revokeObjectURL(u);
  }, [base64, codec]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => { setProgress(a.currentTime); setDuration(a.duration || 0); };
    const onEnd = () => { setPlaying(false); setProgress(0); };
    const onLoaded = () => setDuration(a.duration || 0);
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('ended', onEnd);
    a.addEventListener('loadedmetadata', onLoaded);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('ended', onEnd);
      a.removeEventListener('loadedmetadata', onLoaded);
    };
  }, [url]);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) { a.pause(); setPlaying(false); }
    else { a.play().catch(() => {}); setPlaying(true); }
  };

  const seek = (e) => {
    const a = audioRef.current;
    if (!a || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    a.currentTime = ratio * duration;
    setProgress(a.currentTime);
  };

  const fmt = (s) => {
    if (!isFinite(s) || s < 0) return '0:00';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, '0')}`;
  };

  if (!url) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 10 : 14, width: '100%' }}>
      <audio ref={audioRef} src={url} preload="metadata" />
      <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}
        style={{
          width: compact ? 36 : 42, height: compact ? 36 : 42, borderRadius: '50%',
          border: '1px solid var(--accent)', cursor: 'pointer', flexShrink: 0,
          background: 'var(--accent)', color: 'var(--accent-fg)',
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
        {playing ? <Pause size={compact ? 15 : 17} fill="currentColor" /> : <Play size={compact ? 15 : 17} fill="currentColor" style={{ marginLeft: 2 }} />}
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        {label && <div style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 6, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>}
        <div onClick={seek} style={{ height: 6, background: 'var(--progress-track)', borderRadius: 3, cursor: 'pointer', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: duration ? `${(progress / duration) * 100}%` : '0%', background: 'var(--accent)', borderRadius: 3, transition: 'width 0.1s linear' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted-2)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
          <span>{fmt(progress)}</span><span>{fmt(duration)}</span>
        </div>
      </div>
    </div>
  );
}

function Notice({ type, children, onClose }) {
  const isErr = type === 'error';
  return (
    <div className="slide-up" style={{
      display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px',
      borderRadius: 10, marginTop: 14, fontSize: 13, lineHeight: 1.5,
      background: isErr ? 'var(--danger-bg)' : 'var(--bg-muted)',
      border: `1px solid ${isErr ? 'var(--danger-border)' : 'var(--border)'}`,
      color: isErr ? 'var(--danger)' : 'var(--text-2)'
    }}>
      {isErr ? <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} /> : <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />}
      <div style={{ flex: 1 }}>{children}</div>
      {onClose && <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 2 }}><X size={14} /></button>}
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState('studio');
  const [lastTab, setLastTab] = useState('studio');
  const goTab = (next) => { setLastTab(tab); setTab(next); };
  const goBack = () => setTab(lastTab && lastTab !== tab ? lastTab : 'studio');
  const [apiKey, setApiKey] = useState(loadApiKey);
  const [showKey, setShowKey] = useState(false);
  const [savedKeyMsg, setSavedKeyMsg] = useState(false);
  const [theme, setTheme] = useState(loadTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
  }, [theme]);

  const [text, setText] = useState('Welcome to TheOpenVoice. This is an open-source text-to-speech studio powered by Sarvam AI. Type your text here, choose a voice, and generate natural speech. There are no character limits and no sign-up.');
  const [model, setModel] = useState(DEFAULTS.model);
  const [language, setLanguage] = useState(DEFAULTS.language_code);
  const [voiceId, setVoiceId] = useState(DEFAULTS.speaker);
  const [pace, setPace] = useState(DEFAULTS.pace);
  const [pitch, setPitch] = useState(DEFAULTS.pitch);
  const [loudness, setLoudness] = useState(DEFAULTS.loudness);
  const [temperature, setTemperature] = useState(DEFAULTS.temperature);
  const [sampleRate, setSampleRate] = useState(DEFAULTS.speech_sample_rate);
  const [codec, setCodec] = useState(loadFormat());
  const [preprocess, setPreprocess] = useState(DEFAULTS.enable_preprocessing);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [lastAudio, setLastAudio] = useState(null);

  const [library, setLibrary] = useState([]);
  const [libLoading, setLibLoading] = useState(false);
  const [searchLib, setSearchLib] = useState('');

  const [voiceSearch, setVoiceSearch] = useState('');
  const [voiceGender, setVoiceGender] = useState('all');
  const [showVoicePicker, setShowVoicePicker] = useState(false);

  useEffect(() => { persistApiKey(apiKey); }, [apiKey]);
  useEffect(() => { try { localStorage.setItem(FORMAT_KEY, codec === 'mp3' ? 'mp3' : (codec === 'wav' ? 'wav' : codec)); } catch {} }, [codec]);

  const refreshLibrary = async () => {
    setLibLoading(true);
    try { setLibrary(await listGenerations()); }
    catch (e) { console.error(e); }
    finally { setLibLoading(false); }
  };
  useEffect(() => { refreshLibrary(); }, []);

  const availableVoices = useMemo(() => {
    if (model === 'bulbul:v3') return V3_VOICES;
    const langPrefix = language.split('-')[0];
    return V4_VOICES.filter(v => {
      if (v.langTag === 'enhi') return langPrefix === 'hi' || langPrefix === 'en';
      return v.langTag === langPrefix;
    });
  }, [model, language]);

  useEffect(() => {
    const list = model === 'bulbul:v3' ? V3_VOICES : V4_VOICES.filter(v => {
      const langPrefix = language.split('-')[0];
      if (v.langTag === 'enhi') return langPrefix === 'hi' || langPrefix === 'en';
      return v.langTag === langPrefix;
    });
    if (!list.find(v => v.id === voiceId)) {
      if (list.length > 0) setVoiceId(list[0].id);
      else if (model === 'bulbul:v3') setVoiceId('shubh');
      else setVoiceId('simran_en_customer');
    }
  }, [model, language]);

  const filteredVoices = useMemo(() => {
    let list = availableVoices;
    if (voiceGender !== 'all') list = list.filter(v => v.gender === voiceGender);
    if (voiceSearch.trim()) {
      const q = voiceSearch.toLowerCase();
      list = list.filter(v => v.id.toLowerCase().includes(q) || v.speaker.toLowerCase().includes(q) || v.style.toLowerCase().includes(q));
    }
    return list;
  }, [availableVoices, voiceGender, voiceSearch]);

  const selectedVoice = useMemo(() => {
    return (model === 'bulbul:v3' ? V3_VOICES : V4_VOICES).find(v => v.id === voiceId) || null;
  }, [model, voiceId]);

  const charCount = text.length;
  const chunkEstimate = charCount === 0 ? 0 : Math.ceil(charCount / 2400);
  const langName = (code) => LANGUAGES.find(l => l.code === code)?.name || code;

  const handleGenerate = async () => {
    setError('');
    if (!apiKey.trim()) {
      setError('Add your Sarvam AI API key in Settings to generate speech.');
      goTab('settings');
      return;
    }
    if (!text.trim()) { setError('Enter some text first.'); return; }
    setGenerating(true);
    setProgress({ current: 0, total: Math.max(1, chunkEstimate) });
    try {
      const payload = {
        text,
        apiKey: apiKey.trim(),
        model,
        language_code: language,
        speaker: voiceId,
        pace,
        pitch,
        loudness,
        temperature,
        speech_sample_rate: sampleRate,
        output_audio_codec: codec,
        enable_preprocessing: preprocess,
      };
      const result = await synthesize(payload, setProgress);
      const meta = {
        id: uid(),
        createdAt: Date.now(),
        text,
        textPreview: text.slice(0, 140) + (text.length > 140 ? '…' : ''),
        voiceId,
        speakerName: selectedVoice?.speaker || voiceId,
        style: selectedVoice?.style || 'general',
        gender: selectedVoice?.gender || '',
        language,
        model,
        codec,
        pace, pitch, loudness, temperature,
        sampleRate,
        chunks: result.chunks,
        chars: result.chars,
        audioBase64: result.audioBase64,
      };
      setLastAudio({ base64: result.audioBase64, codec, meta });
      await saveGeneration(meta);
      await refreshLibrary();
    } catch (e) {
      setError(e.message || 'Something went wrong.');
    } finally {
      setGenerating(false);
      setProgress(null);
    }
  };

  const handleDownload = (base64, codecVal, meta) => {
    const name = `theopenvoice-${(meta?.speakerName || 'voice').toLowerCase()}-${new Date(meta?.createdAt || Date.now()).toISOString().slice(0,19).replace(/[:T]/g,'-')}.${extForCodec(codecVal)}`;
    downloadBase64(base64, codecVal, name);
  };

  const handleDelete = async (id) => {
    await deleteGeneration(id);
    await refreshLibrary();
  };

  const handleClearLibrary = async () => {
    if (!confirm('Delete all saved generations from your library? This cannot be undone.')) return;
    await clearGenerations();
    await refreshLibrary();
  };

  const loadFromLibrary = (item) => {
    setText(item.text || '');
    setModel(item.model || DEFAULTS.model);
    setLanguage(item.language || DEFAULTS.language_code);
    setVoiceId(item.voiceId || DEFAULTS.speaker);
    setPace(item.pace ?? DEFAULTS.pace);
    setPitch(item.pitch ?? DEFAULTS.pitch);
    setLoudness(item.loudness ?? DEFAULTS.loudness);
    setTemperature(item.temperature ?? DEFAULTS.temperature);
    setSampleRate(item.sampleRate || DEFAULTS.speech_sample_rate);
    setCodec(item.codec || DEFAULTS.output_audio_codec);
    setLastAudio({ base64: item.audioBase64, codec: item.codec || 'wav', meta: item });
    goTab('studio');
  };

  const filteredLibrary = useMemo(() => {
    const q = searchLib.trim().toLowerCase();
    if (!q) return library;
    return library.filter(it =>
      (it.text || '').toLowerCase().includes(q) ||
      (it.speakerName || '').toLowerCase().includes(q) ||
      (it.voiceId || '').toLowerCase().includes(q)
    );
  }, [library, searchLib]);

  const saveKey = () => {
    persistApiKey(apiKey);
    setSavedKeyMsg(true);
    setTimeout(() => setSavedKeyMsg(false), 2000);
  };

  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      <header style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-elev)', position: 'sticky', top: 0, zIndex: 40 }}>
        <div className="header-inner" style={{ maxWidth: 1240, margin: '0 auto', padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 36, height: 36, borderRadius: 9, background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-fg)' }}>
              <Volume2 size={18} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--text)' }}>TheOpenVoice</span>
                <span className="tag">Open Source</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>Text-to-speech studio powered by Sarvam AI</div>
            </div>
          </div>

          <nav style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {[
              { id: 'studio', icon: Mic2, label: 'Studio' },
              { id: 'library', icon: Library, label: `Library${library.length ? ` (${library.length})` : ''}` },
              { id: 'settings', icon: Settings, label: 'Settings' },
            ].map(t => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button key={t.id} onClick={() => goTab(t.id)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 14px',
                    borderRadius: 9, border: '1px solid', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                    background: active ? 'var(--accent)' : 'transparent',
                    borderColor: active ? 'var(--accent)' : 'transparent',
                    color: active ? 'var(--accent-fg)' : 'var(--muted)',
                    transition: 'all 0.15s',
                    fontFamily: 'inherit'
                  }}>
                  <Icon size={15} /> <span className="hide-mobile-label">{t.label}</span>
                </button>
              );
            })}
            <button onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}
              className="btn-secondary"
              style={{ padding: '8px 10px', display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 4 }}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle theme">
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <a href="https://www.sarvam.ai/" target="_blank" rel="noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 10px', color: 'var(--muted)', textDecoration: 'none', fontSize: 13 }}
              title="Sarvam AI">
              <ExternalLink size={17} />
            </a>
          </nav>
        </div>
      </header>

      <main className="main-pad" style={{ flex: 1, maxWidth: 1240, width: '100%', margin: '0 auto', padding: '28px 20px 40px' }}>

        {tab === 'studio' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {!apiKey.trim() && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-elev)', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--text-2)' }}>
                  <KeyRound size={16} />
                  <span><strong>API key needed.</strong> Add your Sarvam AI key in Settings to start generating speech.</span>
                </div>
                <button className="btn-secondary" onClick={() => goTab('settings')} style={{ padding: '8px 14px' }}>Open Settings</button>
              </div>
            )}

            <div className="studio-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.7fr) minmax(0, 1fr)', gap: 24, alignItems: 'start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div className="panel" style={{ padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>Text</div>
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>Enter the text you want to convert to speech. Long text is supported automatically.</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 11, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>{charCount.toLocaleString()} characters</span>
                      {chunkEstimate > 1 && <span className="tag">{chunkEstimate} parts</span>}
                    </div>
                  </div>

                  <textarea
                    className="input-base"
                    value={text}
                    onChange={e => setText(e.target.value)}
                    placeholder="Type or paste your text here..."
                    style={{ minHeight: 280, resize: 'vertical', lineHeight: 1.75, fontSize: 15, padding: '16px' }}
                  />

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'var(--muted)', flexWrap: 'wrap' }}>
                      <span>{langName(language)}</span>
                      <span style={{ color: 'var(--muted-2)' }}>•</span>
                      <span>{selectedVoice?.speaker || voiceId}</span>
                      <span style={{ color: 'var(--muted-2)' }}>•</span>
                      <span>{codec.toUpperCase()}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {text.length > 0 && (
                        <button onClick={() => setText('')} className="btn-secondary" style={{ padding: '10px 14px' }}>Clear</button>
                      )}
                      <button className="btn-primary" onClick={handleGenerate} disabled={generating} style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minWidth: 160, justifyContent: 'center' }}>
                        {generating ? <><Loader2 size={17} className="spin" /> Generating...</> : <>Generate speech</>}
                      </button>
                    </div>
                  </div>

                  {generating && progress && (
                    <div style={{ marginTop: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ display: 'inline-flex', gap: 2, alignItems: 'flex-end', height: 18 }}>
                            <span className="wave-bar" style={{ animationDelay: '0s' }}></span>
                            <span className="wave-bar" style={{ animationDelay: '0.15s' }}></span>
                            <span className="wave-bar" style={{ animationDelay: '0.3s' }}></span>
                            <span className="wave-bar" style={{ animationDelay: '0.45s' }}></span>
                          </span>
                          Generating{progress.total > 1 ? ` (part ${progress.current} of ${progress.total})` : '...'}
                        </span>
                        <span>{Math.round((progress.current / progress.total) * 100)}%</span>
                      </div>
                      <div style={{ height: 4, background: 'var(--progress-track)', borderRadius: 2, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${(progress.current / progress.total) * 100}%`, background: 'var(--accent)', transition: 'width 0.3s ease' }} />
                      </div>
                    </div>
                  )}

                  {error && <Notice type="error" onClose={() => setError('')}>{error}</Notice>}
                </div>

                {lastAudio && (
                  <div className="panel slide-up" style={{ padding: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>Output</div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {lastAudio.meta?.speakerName} · {langName(lastAudio.meta?.language || language)} · {lastAudio.meta?.chars?.toLocaleString()} chars · {lastAudio.codec.toUpperCase()}
                        </div>
                      </div>
                      <button className="btn-primary" onClick={() => handleDownload(lastAudio.base64, lastAudio.codec, lastAudio.meta)} style={{ padding: '10px 16px', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <Download size={15} /> Download { (lastAudio.codec || 'wav').toUpperCase() }
                      </button>
                    </div>
                    <div style={{ background: 'var(--bg-soft)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px' }}>
                      <AudioPlayer base64={lastAudio.base64} codec={lastAudio.codec} />
                    </div>
                    <p style={{ margin: '12px 0 0', fontSize: 11, color: 'var(--muted-2)' }}>
                      Saved to Library automatically.
                    </p>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="panel" style={{ padding: 20 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 16, color: 'var(--text)' }}>Voice</div>

                  <div style={{ marginBottom: 14 }}>
                    <label className="label">Language</label>
                    <select className="input-base" value={language} onChange={e => setLanguage(e.target.value)}>
                      {LANGUAGES.map(l => (
                        <option key={l.code} value={l.code}>{l.name} ({l.native})</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ marginBottom: 14 }}>
                    <label className="label">Model</label>
                    <select className="input-base" value={model} onChange={e => setModel(e.target.value)}>
                      <option value="bulbul:v4-flash">Bulbul v4 Flash (recommended)</option>
                      <option value="bulbul:v3">Bulbul v3 (all 11 languages)</option>
                    </select>
                  </div>

                  <div style={{ marginBottom: 8 }}>
                    <label className="label">Voice <span className="label-hint">({availableVoices.length} available)</span></label>
                    <button onClick={() => setShowVoicePicker(v => !v)} className="input-base" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', textAlign: 'left' }}>
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 13, color: 'var(--text)', fontWeight: 500 }}>
                          {selectedVoice?.speaker || voiceId}
                          <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · {selectedVoice?.style || 'voice'}</span>
                        </span>
                        <span style={{ display: 'block', fontSize: 10, color: 'var(--muted-2)', marginTop: 2 }}>{voiceId}</span>
                      </span>
                      <ChevronDown size={16} color="#666" style={{ transform: showVoicePicker ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }} />
                    </button>
                  </div>

                  {showVoicePicker && (
                    <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--bg)', padding: 12, marginBottom: 10 }}>
                      <div style={{ position: 'relative', marginBottom: 10 }}>
                        <Search size={14} color="#777" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
                        <input className="input-base" placeholder="Search by name or style..." value={voiceSearch} onChange={e => setVoiceSearch(e.target.value)} style={{ paddingLeft: 32, paddingTop: 8, paddingBottom: 8, fontSize: 12 }} />
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                        {['all','female','male'].map(g => (
                          <button key={g} className={`pill ${voiceGender === g ? 'active' : ''}`} onClick={() => setVoiceGender(g)} style={{ padding: '5px 10px', fontSize: 11 }}>
                            {g === 'all' ? 'All' : g === 'female' ? 'Female' : 'Male'}
                          </button>
                        ))}
                      </div>
                      <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, paddingRight: 4 }}>
                        {filteredVoices.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted-2)', padding: '14px 6px', textAlign: 'center' }}>No voices found for this filter.</div>}
                        {filteredVoices.map(v => {
                          const active = v.id === voiceId;
                          return (
                            <button key={v.id} onClick={() => { setVoiceId(v.id); setShowVoicePicker(false); }}
                              style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                                padding: '9px 10px', borderRadius: 8, border: '1px solid',
                                borderColor: active ? '#111' : 'transparent',
                                background: active ? '#f5f5f5' : 'transparent',
                                cursor: 'pointer', textAlign: 'left', width: '100%', fontFamily: 'inherit'
                              }}>
                              <span style={{ minWidth: 0 }}>
                                <span style={{ display: 'block', fontSize: 12, color: 'var(--text)', fontWeight: 500 }}>{v.speaker} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>· {v.style}</span></span>
                                <span style={{ display: 'block', fontSize: 10, color: 'var(--muted-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.id}</span>
                              </span>
                              <span style={{ fontSize: 10, color: 'var(--muted-2)', textTransform: 'capitalize', flexShrink: 0 }}>{v.gender}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {model === 'bulbul:v4-flash' && (language === 'ml-IN' || language === 'od-IN') && (
                    <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--muted)', lineHeight: 1.5 }}>
                      Bulbul v4 has limited voices for this language. Switch to Bulbul v3 for full coverage.
                    </p>
                  )}

                  <div style={{ marginTop: 14 }}>
                    <label className="label">Format (generation & download)</label>
                    <select className="input-base" value={(codec === 'mp3' || codec === 'wav') ? codec : codec} onChange={e => setCodec(e.target.value)}>
                      <option value="mp3">MP3</option>
                      <option value="wav">WAV</option>
                      <option value="aac">AAC</option>
                      <option value="flac">FLAC</option>
                      <option value="opus">Opus</option>
                    </select>
                  </div>
                </div>

                <div className="panel" style={{ padding: 20 }}>
                  <button
                    onClick={() => setShowAdvanced(v => !v)}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <SlidersHorizontal size={16} color="#111" />
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Advanced controls</span>
                    </span>
                    <ChevronDown size={16} color="#666" style={{ transform: showAdvanced ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                  </button>

                  {!showAdvanced && (
                    <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
                      Adjust speed, pitch, loudness, format, and more.
                    </p>
                  )}

                  {showAdvanced && (
                    <div style={{ marginTop: 18 }}>
                      <Slider label="Pace" hint="speed" value={pace} onChange={setPace} min={0.5} max={2.0} step={0.05} format={v => v.toFixed(2) + 'x'} />
                      <Slider label="Pitch" hint="tone" value={pitch} onChange={setPitch} min={-0.5} max={0.5} step={0.01} format={v => v.toFixed(2)} />
                      <Slider label="Loudness" value={loudness} onChange={setLoudness} min={0.1} max={2.5} step={0.05} format={v => v.toFixed(2) + 'x'} />
                      <Slider label="Expressiveness" hint="temperature" value={temperature} onChange={setTemperature} min={0.01} max={1.0} step={0.01} format={v => v.toFixed(2)} />

                      <div style={{ marginBottom: 14 }}>
                        <label className="label">Output format</label>
                        <select className="input-base" value={codec} onChange={e => setCodec(e.target.value)}>
                          <option value="wav">WAV (best quality)</option>
                          <option value="mp3">MP3</option>
                          <option value="aac">AAC</option>
                          <option value="flac">FLAC (lossless)</option>
                          <option value="opus">Opus</option>
                          <option value="linear16">Linear16 PCM</option>
                          <option value="mulaw">μ-law</option>
                          <option value="alaw">A-law</option>
                        </select>
                      </div>

                      <div style={{ marginBottom: 14 }}>
                        <label className="label">Sample rate</label>
                        <select className="input-base" value={sampleRate} onChange={e => setSampleRate(parseInt(e.target.value, 10))}>
                          {[8000,16000,22050,24000,32000,44100,48000].map(r => (
                            <option key={r} value={r}>{r} Hz{r === 22050 ? ' (default)' : ''}</option>
                          ))}
                        </select>
                        {codec === 'opus' && ![8000,16000,24000,48000].includes(sampleRate) && (
                          <div style={{ marginTop: 6, fontSize: 11, color: 'var(--muted)' }}>Opus works best with 8000, 16000, 24000, or 48000 Hz.</div>
                        )}
                      </div>

                      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--text-2)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={preprocess} onChange={e => setPreprocess(e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--text)' }} />
                        <span>Normalize numbers and English words</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'library' && (
          <div>
            <button onClick={goBack} className="btn-secondary" style={{ padding: '8px 12px', display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <ArrowLeft size={15} /> Back
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>Library</h2>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted)' }}>Your generated audio is saved here automatically.</p>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} color="#777" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                  <input className="input-base" placeholder="Search..." value={searchLib} onChange={e => setSearchLib(e.target.value)} style={{ paddingLeft: 34, width: 220, maxWidth: '100%' }} />
                </div>
                {library.length > 0 && (
                  <button className="btn-secondary" onClick={handleClearLibrary} style={{ color: 'var(--danger)', borderColor: 'var(--danger-border)' }}>
                    Clear all
                  </button>
                )}
              </div>
            </div>

            {libLoading && <div style={{ color: 'var(--muted)', padding: 30, textAlign: 'center' }}>Loading...</div>}

            {!libLoading && filteredLibrary.length === 0 && (
              <div className="panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
                <div style={{ width: 52, height: 52, borderRadius: 14, background: 'var(--bg-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', border: '1px solid var(--border)' }}>
                  <Library size={24} color="#333" />
                </div>
                <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>{library.length === 0 ? 'No audio yet' : 'No matches'}</h3>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', maxWidth: 340, marginLeft: 'auto', marginRight: 'auto', lineHeight: 1.6 }}>
                  {library.length === 0 ? 'Generate speech in the Studio and it will show up here.' : 'Try a different search.'}
                </p>
                {library.length === 0 && (
                  <button className="btn-primary" onClick={() => goTab('studio')} style={{ marginTop: 20 }}>Go to Studio</button>
                )}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {filteredLibrary.map(item => (
                <div key={item.id} className="panel" style={{ padding: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{item.speakerName || item.voiceId}</span>
                        <span className="tag">{langName(item.language)}</span>
                        <span style={{ fontSize: 11, color: 'var(--muted-2)' }}>{(item.codec || 'wav').toUpperCase()}</span>
                        <span style={{ fontSize: 11, color: 'var(--muted-2)' }}>•</span>
                        <span style={{ fontSize: 11, color: 'var(--muted-2)', display: 'inline-flex', alignItems: 'center', gap: 4 }}><Clock size={11} /> {formatDate(item.createdAt)}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {item.textPreview || item.text}
                      </p>
                      <div style={{ marginTop: 8, fontSize: 11, color: 'var(--muted-2)' }}>
                        {Number(item.chars || 0).toLocaleString()} characters{item.chunks > 1 ? ` · ${item.chunks} parts merged` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <button className="btn-secondary" onClick={() => handleDownload(item.audioBase64, item.codec || 'wav', item)} title={`Download ${(item.codec||'wav').toUpperCase()}`} style={{ padding: '8px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Download size={14} /> <span className="hide-mobile-label">Download {(item.codec || 'wav').toUpperCase()}</span>
                      </button>
                      <button className="btn-secondary" onClick={() => loadFromLibrary(item)} title="Open in Studio" style={{ padding: '8px 12px' }}>Open</button>
                      <button className="btn-secondary" onClick={() => handleDelete(item.id)} title="Delete" style={{ padding: '8px 12px', color: 'var(--danger)', borderColor: 'var(--danger-border)' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div style={{ marginTop: 14, background: 'var(--bg-soft)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
                    <AudioPlayer base64={item.audioBase64} codec={item.codec || 'wav'} compact />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'settings' && (
          <div style={{ maxWidth: 760, margin: '0 auto' }}>
            <button onClick={goBack} className="btn-secondary" style={{ padding: '8px 12px', display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <ArrowLeft size={15} /> Back
            </button>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>Settings</h2>
            <p style={{ margin: '6px 0 24px', fontSize: 13, color: 'var(--muted)' }}>Add your Sarvam AI API key to use the studio.</p>

            <div className="panel" style={{ padding: 24, marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <KeyRound size={18} color="#111" />
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>Sarvam AI API key</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>Stored locally in your browser. Not saved in code.</div>
                </div>
              </div>

              <label className="label">API key</label>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input
                  className="input-base"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  placeholder="Paste your Sarvam AI API key here"
                  style={{ flex: 1, minWidth: 220, fontFamily: 'ui-monospace, SFMono-Regular, monospace', fontSize: 13 }}
                />
                <button className="btn-secondary" onClick={() => setShowKey(v => !v)} style={{ padding: '10px 14px' }}>{showKey ? 'Hide' : 'Show'}</button>
                <button className="btn-primary" onClick={saveKey} style={{ padding: '10px 18px', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {savedKeyMsg ? <><Check size={16} /> Saved</> : 'Save key'}
                </button>
              </div>
              <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--muted)', lineHeight: 1.7 }}>
                Your key is sent only to your local TheOpenVoice server, which forwards the request to Sarvam AI. It is never embedded in this project.
              </p>
            </div>

            <div className="panel" style={{ padding: 24, marginBottom: 20 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>How to get a key</div>
              <ol style={{ margin: 0, paddingLeft: 18, color: 'var(--text-2)', fontSize: 13, lineHeight: 1.9 }}>
                <li>Go to <a href="https://dashboard.sarvam.ai/" target="_blank" rel="noreferrer" style={{ color: 'var(--text)' }}>dashboard.sarvam.ai</a>.</li>
                <li>Sign in and create an API key.</li>
                <li>Paste it above and save.</li>
              </ol>
              <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <a href="https://dashboard.sarvam.ai/" target="_blank" rel="noreferrer" className="btn-secondary" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  Get API key <ExternalLink size={14} />
                </a>
                <a href="https://docs.sarvam.ai/" target="_blank" rel="noreferrer" className="btn-secondary" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  Sarvam docs <ExternalLink size={14} />
                </a>
              </div>
            </div>

            <div className="panel" style={{ padding: 24, marginBottom: 20 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>Generation & download format</div>
              <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--muted)', lineHeight: 1.7 }}>
                Choose the format used when generating audio. Downloads will be saved in this same format.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[
                  { id: 'mp3', label: 'MP3', desc: 'Smaller file, widely compatible' },
                  { id: 'wav', label: 'WAV', desc: 'Best quality, uncompressed' },
                ].map(opt => (
                  <button key={opt.id} onClick={() => setCodec(opt.id)}
                    className={`pill ${codec === opt.id ? 'active' : ''}`}
                    style={{ padding: '10px 14px', alignItems: 'flex-start', flexDirection: 'column', gap: 2, minWidth: 160 }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>{opt.label}</span>
                    <span style={{ fontSize: 11, opacity: 0.85, fontWeight: 400 }}>{opt.desc}</span>
                  </button>
                ))}
              </div>
              <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--muted)' }}>
                Selected: <strong style={{ color: 'var(--text)' }}>{codec.toUpperCase()}</strong>. Generate after selecting to get audio in this format.
              </p>
            </div>

            <div className="panel" style={{ padding: 24 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>About</div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-2)', lineHeight: 1.8 }}>
                <strong style={{ color: 'var(--text)' }}>TheOpenVoice</strong> is a free, open-source text-to-speech studio powered by <strong style={{ color: 'var(--text)' }}>Sarvam AI</strong>.
                It supports Indian languages, multiple voices, voice controls, downloads, and a local library — with no sign-up and no character limits.
              </p>
              <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--text-2)', lineHeight: 1.8 }}>
                Built for developers and creators who want a simple, practical voice tool. If you are building with Indian languages, check out <a href="https://www.sarvam.ai/" target="_blank" rel="noreferrer" style={{ color: 'var(--text)' }}>Sarvam AI</a> and their APIs.
              </p>
            </div>
          </div>
        )}
      </main>

      <footer style={{ borderTop: '1px solid var(--border)', padding: '20px', color: 'var(--muted)', fontSize: 12, background: 'var(--bg-elev)' }}>
        <div style={{ maxWidth: 1240, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div><span style={{ color: 'var(--text)', fontWeight: 600 }}>TheOpenVoice</span> · Open source text-to-speech</div>
          <div>Powered by <a href="https://www.sarvam.ai/" target="_blank" rel="noreferrer" style={{ color: 'var(--text)', textDecoration: 'none', fontWeight: 500 }}>Sarvam AI</a></div>
        </div>
      </footer>
    </div>
  );
}
