import { useEffect, useMemo, useRef, useState } from 'react';
import { createAvatar } from '@dicebear/core';
import {
  adventurer,
  avataaars,
  bottts,
  identicon,
  lorelei,
  micah,
  notionists,
  rings,
  shapes,
} from '@dicebear/collection';
import { Dices, ImagePlus, RotateCcw, Sparkles, UploadCloud } from 'lucide-react';
import { Button, Modal, Notice, Select } from './UI';

type StyleKey =
  | 'avataaars'
  | 'adventurer'
  | 'lorelei'
  | 'notionists'
  | 'micah'
  | 'bottts'
  | 'shapes'
  | 'rings'
  | 'identicon';

const USER_STYLES: { key: StyleKey; label: string; style: any }[] = [
  { key: 'avataaars', label: 'Classic Character', style: avataaars },
  { key: 'adventurer', label: 'Adventurer', style: adventurer },
  { key: 'lorelei', label: 'Illustrated', style: lorelei },
  { key: 'notionists', label: 'Sketch', style: notionists },
  { key: 'micah', label: 'Minimal Portrait', style: micah },
  { key: 'bottts', label: 'Robots', style: bottts },
];

const ORG_STYLES: { key: StyleKey; label: string; style: any }[] = [
  { key: 'shapes', label: 'Geometric Shapes', style: shapes },
  { key: 'rings', label: 'Concentric Rings', style: rings },
  { key: 'identicon', label: 'Identicon Grid', style: identicon },
  { key: 'bottts', label: 'Tech Emblem', style: bottts },
];

const BG_COLORS = [
  { hex: 'b6e3f4', label: 'Sky' },
  { hex: 'c0aede', label: 'Lavender' },
  { hex: 'd1d4f9', label: 'Periwinkle' },
  { hex: 'ffd5dc', label: 'Blush' },
  { hex: 'ffdfbf', label: 'Peach' },
  { hex: '166544', label: 'Vault Forest' },
  { hex: '255c7a', label: 'Slate Blue' },
  { hex: '2c2b27', label: 'Obsidian' },
];

const SKIN_COLORS = ['ffdbb4', 'edb98a', 'fd9841', 'd08b5b', 'ae5d29', '614335'];
const HAIR_COLORS = ['2c1b18', '4a312c', 'a55728', 'b58143', 'd6b370', 'c93305', 'e8e1e1'];

const PRESET_SEEDS = ['Felix', 'Aneka', 'Zoe', 'Leo', 'Maya', 'Atlas', 'Nova', 'Kai'];

export function AvatarStudioModal({
  userName,
  mode = 'user',
  busy,
  error,
  onClose,
  onSave,
}: {
  userName: string;
  mode?: 'user' | 'organisation';
  busy: boolean;
  error?: string;
  onClose: () => void;
  onSave: (file: File) => Promise<void>;
}) {
  const stylesList = mode === 'organisation' ? ORG_STYLES : USER_STYLES;
  const [tab, setTab] = useState<'character' | 'upload'>('character');

  // Character / logo builder state
  const [styleKey, setStyleKey] = useState<StyleKey>(mode === 'organisation' ? 'shapes' : 'avataaars');
  const [seed, setSeed] = useState(userName || 'Vault');
  const [bgColor, setBgColor] = useState('b6e3f4');

  // Avataaars detailed traits
  const [skinColor, setSkinColor] = useState('edb98a');
  const [hairColor, setHairColor] = useState('2c1b18');
  const [top, setTop] = useState('shortFlat');
  const [eyes, setEyes] = useState('default');
  const [mouth, setMouth] = useState('smile');
  const [accessories, setAccessories] = useState('none');
  const [facialHair, setFacialHair] = useState('none');
  const [clothing, setClothing] = useState('hoodie');

  // Custom photo upload & crop state
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [draggingPan, setDraggingPan] = useState(false);
  const [localError, setLocalError] = useState('');
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const uploadCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  const activeStyle = useMemo(
    () => stylesList.find((s) => s.key === styleKey)?.style || stylesList[0].style,
    [stylesList, styleKey],
  );

  const characterDataUri = useMemo(() => {
    const baseOpts: Record<string, unknown> = {
      seed,
      size: 256,
      backgroundColor: [bgColor],
    };

    if (styleKey === 'avataaars') {
      baseOpts.skinColor = [skinColor];
      baseOpts.hairColor = [hairColor];
      baseOpts.top = [top];
      baseOpts.eyes = [eyes];
      baseOpts.mouth = [mouth];
      baseOpts.clothing = [clothing];
      baseOpts.accessoriesProbability = accessories === 'none' ? 0 : 100;
      if (accessories !== 'none') baseOpts.accessories = [accessories];
      baseOpts.facialHairProbability = facialHair === 'none' ? 0 : 100;
      if (facialHair !== 'none') baseOpts.facialHair = [facialHair];
    }

    return createAvatar(activeStyle, baseOpts).toDataUri();
  }, [activeStyle, styleKey, seed, bgColor, skinColor, hairColor, top, eyes, mouth, accessories, facialHair, clothing]);

  const quickPresets = useMemo(
    () =>
      PRESET_SEEDS.map((presetSeed, i) => ({
        seed: presetSeed,
        bg: BG_COLORS[i % BG_COLORS.length].hex,
        uri: createAvatar(activeStyle, {
          seed: presetSeed,
          size: 96,
          backgroundColor: [BG_COLORS[i % BG_COLORS.length].hex],
        }).toDataUri(),
      })),
    [activeStyle],
  );

  function loadImageFile(file: File | null) {
    setLocalError('');
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setLocalError('Please choose a PNG, JPG, or WEBP image.');
      return;
    }
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImageUrl(url);
      setImageEl(img);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setLocalError('Could not read that image file.');
    };
    img.src = url;
  }

  useEffect(() => {
    if (tab !== 'upload') return;
    const canvas = uploadCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);

    if (imageEl) {
      const baseScale = Math.max(size / imageEl.width, size / imageEl.height);
      const drawW = imageEl.width * baseScale * zoom;
      const drawH = imageEl.height * baseScale * zoom;
      const cx = size / 2 + offsetX;
      const cy = size / 2 + offsetY;
      ctx.fillStyle = '#141413';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(imageEl, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    } else {
      ctx.fillStyle = '#242320';
      ctx.fillRect(0, 0, size, size);
    }
  }, [tab, imageEl, zoom, offsetX, offsetY]);

  function randomize() {
    setSeed(`vault-${Math.random().toString(36).slice(2, 8)}`);
    const rand = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
    setBgColor(rand(BG_COLORS).hex);
    if (styleKey === 'avataaars') {
      setSkinColor(rand(SKIN_COLORS));
      setHairColor(rand(HAIR_COLORS));
      setTop(rand(['shortFlat', 'shortCurly', 'straight01', 'bob', 'bun', 'dreads01', 'fro', 'frizzle']));
      setEyes(rand(['default', 'happy', 'wink', 'side', 'squint', 'surprised']));
      setMouth(rand(['smile', 'default', 'twinkle', 'serious']));
      setAccessories(rand(['none', 'none', 'prescription02', 'round', 'sunglasses', 'wayfarers']));
      setClothing(rand(['hoodie', 'blazerAndShirt', 'collarAndSweater', 'graphicShirt']));
    }
  }

  async function handleSave() {
    setLocalError('');
    const outSize = 256;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outSize;
    outCanvas.height = outSize;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;

    if (tab === 'character') {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => {
          ctx.drawImage(img, 0, 0, outSize, outSize);
          resolve();
        };
        img.onerror = () => reject(new Error('Could not render character avatar.'));
        img.src = characterDataUri;
      });
    } else if (imageEl) {
      const scaleRatio = outSize / 160;
      const baseScale = Math.max(outSize / imageEl.width, outSize / imageEl.height);
      const drawW = imageEl.width * baseScale * zoom;
      const drawH = imageEl.height * baseScale * zoom;
      const cx = outSize / 2 + offsetX * scaleRatio;
      const cy = outSize / 2 + offsetY * scaleRatio;
      ctx.drawImage(imageEl, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    } else {
      setLocalError('Choose an image first or switch to Character Studio.');
      return;
    }

    const blob = await new Promise<Blob | null>((resolve) => outCanvas.toBlob(resolve, 'image/png'));
    if (!blob) {
      setLocalError('Could not generate avatar image.');
      return;
    }
    const file = new File([blob], 'avatar.png', { type: 'image/png' });
    await onSave(file);
  }

  return (
    <Modal
      title={mode === 'organisation' ? 'Customize organisation logo' : 'Customize avatar'}
      size="wide"
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void handleSave()} loading={busy} disabled={tab === 'upload' && !imageEl}>
            Save avatar
          </Button>
        </>
      }
    >
      <div className="avatar-studio">
        <div className="avatar-studio-top">
          <div className="filter-tabs" role="tablist" aria-label="Avatar source">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'character'}
              className={`filter-tab ${tab === 'character' ? 'active' : ''}`}
              onClick={() => setTab('character')}
            >
              <Sparkles size={13} style={{ marginRight: '0.3rem', verticalAlign: '-2px' }} />
              Character Studio
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'upload'}
              className={`filter-tab ${tab === 'upload' ? 'active' : ''}`}
              onClick={() => setTab('upload')}
            >
              <ImagePlus size={13} style={{ marginRight: '0.3rem', verticalAlign: '-2px' }} />
              Upload &amp; crop
            </button>
          </div>
          {tab === 'character' ? (
            <Button variant="secondary" size="small" onClick={randomize}>
              <Dices size={14} /> Randomize
            </Button>
          ) : null}
        </div>

        <div className="avatar-studio-body">
          <div className="avatar-studio-preview-col">
            {tab === 'character' ? (
              <>
                <div className="avatar-crop-frame">
                  <img src={characterDataUri} alt="Avatar preview" style={{ width: '100%', height: '100%', display: 'block' }} />
                </div>
                <span className="avatar-crop-hint">Live character</span>
                <div className="avatar-presets-block">
                  <span className="avatar-presets-label">Quick presets</span>
                  <div className="avatar-quick-presets">
                    {quickPresets.map((p) => (
                      <button
                        key={p.seed}
                        type="button"
                        className={`avatar-mini-preset ${seed === p.seed ? 'is-selected' : ''}`}
                        onClick={() => {
                          setSeed(p.seed);
                          setBgColor(p.bg);
                        }}
                        title={`Preset ${p.seed}`}
                      >
                        <img src={p.uri} alt={p.seed} />
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div
                  className={`avatar-crop-frame ${imageEl ? 'is-draggable' : ''} ${draggingPan ? 'is-panning' : ''}`}
                  onPointerDown={(e) => {
                    if (!imageEl) return;
                    setDraggingPan(true);
                    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!draggingPan || !dragStartRef.current) return;
                    setOffsetX(dragStartRef.current.ox + (e.clientX - dragStartRef.current.x));
                    setOffsetY(dragStartRef.current.oy + (e.clientY - dragStartRef.current.y));
                  }}
                  onPointerUp={() => {
                    setDraggingPan(false);
                    dragStartRef.current = null;
                  }}
                >
                  <canvas ref={uploadCanvasRef} width={160} height={160} />
                  {!imageEl ? (
                    <div className="avatar-crop-empty">
                      <UploadCloud size={22} />
                      <span>No image</span>
                    </div>
                  ) : null}
                </div>
                <span className="avatar-crop-hint">{imageEl ? 'Drag image to reposition' : 'Upload a photo'}</span>
              </>
            )}
          </div>

          <div className="avatar-studio-controls">
            {tab === 'character' ? (
              <>
                <div className="avatar-controls-top-row">
                  <div className="field">
                    <label htmlFor="avatar-style">Character style</label>
                    <Select
                      id="avatar-style"
                      size="small"
                      value={styleKey}
                      onChange={(v) => setStyleKey(v as StyleKey)}
                      options={stylesList.map((s) => ({ value: s.key, label: s.label }))}
                    />
                  </div>
                  <div className="field">
                    <label>Background</label>
                    <div className="avatar-color-row">
                      {BG_COLORS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          className={`avatar-color-dot ${bgColor === c.hex ? 'is-selected' : ''}`}
                          style={{ backgroundColor: `#${c.hex}` }}
                          onClick={() => setBgColor(c.hex)}
                          title={c.label}
                          aria-label={c.label}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {styleKey === 'avataaars' ? (
                  <>
                    <div className="avatar-controls-grid">
                      <div className="field">
                        <label>Skin tone</label>
                        <div className="avatar-color-row">
                          {SKIN_COLORS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              className={`avatar-color-dot ${skinColor === hex ? 'is-selected' : ''}`}
                              style={{ backgroundColor: `#${hex}` }}
                              onClick={() => setSkinColor(hex)}
                              aria-label={`Skin tone ${hex}`}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="field">
                        <label>Hair color</label>
                        <div className="avatar-color-row">
                          {HAIR_COLORS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              className={`avatar-color-dot ${hairColor === hex ? 'is-selected' : ''}`}
                              style={{ backgroundColor: `#${hex}` }}
                              onClick={() => setHairColor(hex)}
                              aria-label={`Hair color ${hex}`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="avatar-controls-grid">
                      <div className="field">
                        <label>Hair / Hat</label>
                        <Select
                          size="small"
                          value={top}
                          onChange={setTop}
                          options={[
                            { value: 'shortFlat', label: 'Short Flat' },
                            { value: 'shortCurly', label: 'Short Curly' },
                            { value: 'shortRound', label: 'Short Round' },
                            { value: 'straight01', label: 'Long Straight' },
                            { value: 'bob', label: 'Bob' },
                            { value: 'bun', label: 'Bun' },
                            { value: 'dreads01', label: 'Dreads' },
                            { value: 'fro', label: 'Afro' },
                            { value: 'frizzle', label: 'Frizzle' },
                            { value: 'hijab', label: 'Hijab' },
                            { value: 'turban', label: 'Turban' },
                            { value: 'hat', label: 'Beanie / Hat' },
                          ]}
                        />
                      </div>
                      <div className="field">
                        <label>Eyes</label>
                        <Select
                          size="small"
                          value={eyes}
                          onChange={setEyes}
                          options={[
                            { value: 'default', label: 'Default' },
                            { value: 'happy', label: 'Happy' },
                            { value: 'wink', label: 'Wink' },
                            { value: 'side', label: 'Side Glance' },
                            { value: 'squint', label: 'Squint' },
                            { value: 'surprised', label: 'Surprised' },
                            { value: 'hearts', label: 'Hearts' },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="avatar-controls-grid">
                      <div className="field">
                        <label>Expression</label>
                        <Select
                          size="small"
                          value={mouth}
                          onChange={setMouth}
                          options={[
                            { value: 'smile', label: 'Smile' },
                            { value: 'default', label: 'Neutral' },
                            { value: 'twinkle', label: 'Grin' },
                            { value: 'serious', label: 'Serious' },
                            { value: 'tongue', label: 'Playful' },
                            { value: 'disbelief', label: 'Surprised' },
                          ]}
                        />
                      </div>
                      <div className="field">
                        <label>Glasses</label>
                        <Select
                          size="small"
                          value={accessories}
                          onChange={setAccessories}
                          options={[
                            { value: 'none', label: 'None' },
                            { value: 'prescription02', label: 'Classic Glasses' },
                            { value: 'round', label: 'Round Glasses' },
                            { value: 'sunglasses', label: 'Sunglasses' },
                            { value: 'wayfarers', label: 'Wayfarers' },
                            { value: 'kurt', label: 'Retro Frames' },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="avatar-controls-grid">
                      <div className="field">
                        <label>Facial hair</label>
                        <Select
                          size="small"
                          value={facialHair}
                          onChange={setFacialHair}
                          options={[
                            { value: 'none', label: 'None' },
                            { value: 'beardLight', label: 'Light Beard' },
                            { value: 'beardMedium', label: 'Full Beard' },
                            { value: 'moustacheFancy', label: 'Mustache' },
                          ]}
                        />
                      </div>
                      <div className="field">
                        <label>Outfit</label>
                        <Select
                          size="small"
                          value={clothing}
                          onChange={setClothing}
                          options={[
                            { value: 'hoodie', label: 'Hoodie' },
                            { value: 'blazerAndShirt', label: 'Blazer & Shirt' },
                            { value: 'collarAndSweater', label: 'Collar Sweater' },
                            { value: 'graphicShirt', label: 'Graphic Tee' },
                            { value: 'overall', label: 'Overalls' },
                          ]}
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--mut)', lineHeight: 1.5 }}>
                    Pick a preset above or click <strong>Randomize</strong> to generate unique variations in this style.
                  </p>
                )}
              </>
            ) : (
              <>
                <label className="button button-secondary button-small" style={{ width: 'fit-content', cursor: 'pointer' }}>
                  <UploadCloud size={15} /> {imageEl ? 'Choose another image' : 'Choose PNG / JPG / WEBP'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      loadImageFile(e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />
                </label>
                {imageEl ? (
                  <div className="avatar-zoom-controls">
                    <div className="field">
                      <label htmlFor="avatar-zoom">Zoom ({zoom.toFixed(1)}×)</label>
                      <input
                        id="avatar-zoom"
                        type="range"
                        min={1}
                        max={3}
                        step={0.05}
                        value={zoom}
                        onChange={(e) => setZoom(Number(e.target.value))}
                      />
                    </div>
                    <Button
                      variant="quiet"
                      size="small"
                      onClick={() => {
                        setZoom(1);
                        setOffsetX(0);
                        setOffsetY(0);
                      }}
                    >
                      <RotateCcw size={14} /> Reset crop
                    </Button>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--mut)', lineHeight: 1.5 }}>
                    Upload any photo or logo, then zoom and drag to frame your circular avatar.
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {localError || error ? <Notice kind="error">{localError || error}</Notice> : null}
      </div>
    </Modal>
  );
}
