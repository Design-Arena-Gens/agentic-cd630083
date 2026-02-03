"use client";

import NextImage from "next/image";
import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

type CinematicStyle = "tealOrange" | "moodyNoir" | "goldenHour";
type VibeTag = "Executive" | "Innovator" | "Creative" | "Trusted Advisor" | "Disruptor";
type StatusLevel = "pending" | "checking" | "ok" | "warn" | "error";

interface AutoCheckState {
  status: StatusLevel;
  message: string;
}

interface ImageMeta {
  width: number;
  height: number;
}

interface PreviewLook {
  filter: string;
  overlay: string;
  overlayOpacity: number;
  vignetteStrength: number;
}

interface AutoCheckBundle {
  face: AutoCheckState;
  distortion: AutoCheckState;
}

interface FaceDetector {
  detect: (image: HTMLImageElement) => Promise<{ boundingBox: DOMRectReadOnly }[]>;
}

declare global {
  interface Window {
    FaceDetector?: new (options?: { fastMode?: boolean; maxDetectedFaces?: number }) => FaceDetector;
  }
}

const vibeOptions: VibeTag[] = ["Executive", "Innovator", "Creative", "Trusted Advisor", "Disruptor"];

const cn = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" ");

const getPreviewLook = (style: CinematicStyle, strength: number): PreviewLook => {
  const clamped = Math.min(Math.max(strength, 0), 1);

  if (style === "moodyNoir") {
    return {
      filter: `grayscale(${0.45 + clamped * 0.55}) contrast(${1 + clamped * 0.6}) brightness(${0.95 - clamped * 0.1})`,
      overlay: `radial-gradient(circle at 50% 25%, rgba(255, 255, 255, ${0.08 * clamped}), transparent 60%)`,
      overlayOpacity: 0.9,
      vignetteStrength: 0.35 + clamped * 0.4,
    };
  }

  if (style === "goldenHour") {
    return {
      filter: `contrast(${1 + clamped * 0.4}) saturate(${1 + clamped * 0.65}) brightness(${1 + clamped * 0.12})`,
      overlay: `linear-gradient(140deg, rgba(255, 180, 90, ${0.35 * clamped}), rgba(255, 115, 80, ${0.25 * clamped}))`,
      overlayOpacity: 0.8,
      vignetteStrength: 0.25 + clamped * 0.35,
    };
  }

  return {
    filter: `contrast(${1 + clamped * 0.35}) saturate(${1 + clamped * 0.75}) brightness(${1 + clamped * 0.08})`,
    overlay: `linear-gradient(160deg, rgba(0, 160, 255, ${0.3 * clamped}), rgba(255, 120, 60, ${0.25 * clamped}))`,
    overlayOpacity: 0.75,
    vignetteStrength: 0.3 + clamped * 0.45,
  };
};

const evaluateDistortion = (meta: ImageMeta): AutoCheckState => {
  const { width, height } = meta;
  const minEdge = Math.min(width, height);
  const aspect = width / height;
  if (minEdge < 600) {
    return {
      status: "warn",
      message: "Resolution looks soft (<600px on shortest side). Consider a higher-res upload.",
    };
  }

  if (aspect < 0.65 || aspect > 1.6) {
    return {
      status: "warn",
      message: "Portrait will be heavily cropped to square. Ensure the face stays centered.",
    };
  }

  return {
    status: "ok",
    message: "Resolution and crop look solid for a 400×400 LinkedIn export.",
  };
};

const detectFaceVisibility = async (src: string, meta: ImageMeta): Promise<AutoCheckState> => {
  if (typeof window === "undefined") {
    return { status: "pending", message: "Preparing analysis..." };
  }

  if (!window.FaceDetector) {
    return {
      status: "warn",
      message: "Browser lacks face detector. Confirm framing manually.",
    };
  }

  try {
    const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 5 });
    const image = new Image();
    image.src = src;
    await image.decode();
    const faces = await detector.detect(image);

    if (!faces.length) {
      return {
        status: "warn",
        message: "No clear face found automatically. Adjust lighting or crop if needed.",
      };
    }

    const largest = faces.reduce((largestFace, current) => {
      const largestArea = largestFace.boundingBox.width * largestFace.boundingBox.height;
      const currentArea = current.boundingBox.width * current.boundingBox.height;
      return currentArea > largestArea ? current : largestFace;
    });

    const faceCoverage = largest.boundingBox.height / meta.height;
    if (faceCoverage < 0.25) {
      return {
        status: "warn",
        message: "Face appears distant. Bring the subject closer in the frame.",
      };
    }

    if (faceCoverage > 0.75) {
      return {
        status: "warn",
        message: "Face crops tightly. Leave a bit more headroom if possible.",
      };
    }

    return {
      status: "ok",
      message: "Face detection passed — visibility and framing look strong.",
    };
  } catch (error) {
    return {
      status: "warn",
      message: "Auto face check failed. Review framing manually.",
    };
  }
};

const formatDimensions = (meta: ImageMeta | null) => {
  if (!meta) return "—";
  return `${meta.width} × ${meta.height}px`;
};

const deriveBadge = (checks: AutoCheckBundle, hasImage: boolean) => {
  if (!hasImage) {
    return {
      label: "LinkedIn-safe check idle",
      tone: "idle",
      description: "Upload a headshot to run the quick compliance scan.",
    };
  }

  if (checks.face.status === "checking" || checks.distortion.status === "checking") {
    return { label: "Running checks…", tone: "neutral", description: "Analyzing face visibility and crop quality." };
  }

  if (checks.face.status === "ok" && checks.distortion.status === "ok") {
    return {
      label: "LinkedIn-safe ✅",
      tone: "success",
      description: "Looks ready — export at 400×400 and post with confidence.",
    };
  }

  if (checks.face.status === "error" || checks.distortion.status === "error") {
    return {
      label: "Validation failed",
      tone: "danger",
      description: "Fix the highlighted issues before exporting.",
    };
  }

  return {
    label: "Needs a quick tweak",
    tone: "warn",
    description: "Review the recommendations below before downloading.",
  };
};

const buildCanvasFilter = (style: CinematicStyle, strength: number) => {
  const clamped = Math.min(Math.max(strength, 0), 1);
  if (style === "moodyNoir") {
    return `grayscale(${0.35 + 0.5 * clamped}) contrast(${1 + 0.55 * clamped}) brightness(${0.95 - 0.08 * clamped})`;
  }
  if (style === "goldenHour") {
    return `saturate(${1 + 0.75 * clamped}) contrast(${1 + 0.28 * clamped}) brightness(${1 + 0.1 * clamped})`;
  }
  return `saturate(${1 + 0.85 * clamped}) contrast(${1 + 0.4 * clamped}) brightness(${1 + 0.06 * clamped})`;
};

const applyCinematicOverlay = (
  ctx: CanvasRenderingContext2D,
  style: CinematicStyle,
  strength: number,
  size: number,
) => {
  const clamped = Math.min(Math.max(strength, 0), 1);
  const overlay = ctx.createLinearGradient(0, 0, size, size);
  if (style === "moodyNoir") {
    const vignetteStrength = 0.4 + clamped * 0.35;
    const overlayAlpha = 0.15 + clamped * 0.35;
    const radial = ctx.createRadialGradient(
      size / 2,
      size * 0.35,
      size * 0.1,
      size / 2,
      size / 2,
      size * 0.7,
    );
    radial.addColorStop(0, `rgba(255, 255, 255, ${0.05 * clamped})`);
    radial.addColorStop(1, `rgba(0, 0, 0, ${overlayAlpha})`);
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = `rgba(7, 7, 12, ${overlayAlpha + 0.2})`;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(0,0,0,0)";
    ctx.shadowColor = `rgba(0, 0, 0, ${0.45 + vignetteStrength * 0.4})`;
    ctx.shadowBlur = size * (0.08 + vignetteStrength * 0.12);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.beginPath();
    ctx.rect(-size, -size, size * 3, size * 3);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";
    return;
  }

  if (style === "goldenHour") {
    overlay.addColorStop(0, `rgba(255, 190, 110, ${0.45 * clamped})`);
    overlay.addColorStop(1, `rgba(255, 90, 60, ${0.18 * clamped})`);
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = `rgba(255, 190, 120, ${0.12 + 0.18 * clamped})`;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = "source-over";
    return;
  }

  overlay.addColorStop(0, `rgba(0, 180, 255, ${0.38 * clamped})`);
  overlay.addColorStop(1, `rgba(255, 150, 85, ${0.28 * clamped})`);
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = overlay;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "color";
  ctx.fillStyle = `rgba(255, 150, 80, ${0.1 + 0.2 * clamped})`;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "source-over";
};

const downloadCinematicSquare = async (
  dataUrl: string,
  style: CinematicStyle,
  intensity: number,
  fileName: string,
) => {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();

  const canvas = document.createElement("canvas");
  const size = 400;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas unavailable");
  }

  const { naturalWidth: width, naturalHeight: height } = image;
  const minEdge = Math.min(width, height);
  const sx = (width - minEdge) / 2;
  const sy = (height - minEdge) / 2;

  ctx.filter = buildCanvasFilter(style, intensity);
  ctx.drawImage(image, sx, sy, minEdge, minEdge, 0, 0, size, size);
  ctx.filter = "none";
  applyCinematicOverlay(ctx, style, intensity, size);

  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/jpeg", 0.92);
  link.download = fileName || "linkedin-cinematic.jpg";
  link.click();
};

const tagDescriptions: Record<VibeTag, string> = {
  Executive: "Sharp, confident, boardroom-ready presence.",
  Innovator: "Curious spark with forward-leaning posture.",
  Creative: "Playful angles and expressive energy.",
  "Trusted Advisor": "Warm, composed, approachable authority.",
  Disruptor: "Bold look with high-contrast, future-facing tone.",
};

export default function Home() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [imageMeta, setImageMeta] = useState<ImageMeta | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [checks, setChecks] = useState<AutoCheckBundle>({
    face: { status: "pending", message: "Upload a headshot to analyze visibility." },
    distortion: { status: "pending", message: "We'll review crop + resolution automatically." },
  });
  const [intensity, setIntensity] = useState(65);
  const [style, setStyle] = useState<CinematicStyle>("tealOrange");
  const [selectedTags, setSelectedTags] = useState<VibeTag[]>(["Executive", "Trusted Advisor"]);
  const [customPrompt, setCustomPrompt] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const normalizedIntensity = useMemo(() => intensity / 100, [intensity]);
  const previewLook = useMemo(() => getPreviewLook(style, normalizedIntensity), [style, normalizedIntensity]);
  const badge = useMemo(
    () => deriveBadge(checks, Boolean(originalImage)),
    [checks, originalImage],
  );

  const handleFile = useCallback((file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFeedback("Please upload an image file (JPEG or PNG).");
      return;
    }
    setFeedback(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setOriginalImage(result);
      setFileName(file.name.replace(/\.[^/.]+$/, "")); // strip extension for download label
    };
    reader.onerror = () => setFeedback("We couldn't read that file. Try a different image.");
    reader.readAsDataURL(file);
  }, []);

  const onInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.item(0) ?? null;
      handleFile(file);
    },
    [handleFile],
  );

  const onDrop = useCallback(
    (event: DragEvent<HTMLLabelElement>) => {
      event.preventDefault();
      setIsDragActive(false);
      if (!event.dataTransfer?.files?.length) return;
      const [file] = Array.from(event.dataTransfer.files);
      handleFile(file ?? null);
    },
    [handleFile],
  );

  const onDragEnter = useCallback((event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragActive(true);
  }, []);

  const onDragLeave = useCallback((event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragActive(false);
  }, []);

  const toggleTag = useCallback((tag: VibeTag) => {
    setSelectedTags((current) => {
      if (current.includes(tag)) {
        return current.filter((entry) => entry !== tag);
      }
      return [...current, tag];
    });
  }, []);

  useEffect(() => {
    if (!originalImage) {
      setImageMeta(null);
      setChecks({
        face: { status: "pending", message: "Upload a headshot to analyze visibility." },
        distortion: { status: "pending", message: "We'll review crop + resolution automatically." },
      });
      return;
    }

    let cancelled = false;
    const image = new Image();
    image.src = originalImage;
    image.onload = () => {
      if (cancelled) return;
      setImageMeta({
        width: image.naturalWidth,
        height: image.naturalHeight,
      });
    };
    image.onerror = () => {
      if (cancelled) return;
      setFeedback("Failed to load the image preview. Try uploading again.");
      setOriginalImage(null);
    };
    return () => {
      cancelled = true;
    };
  }, [originalImage]);

  useEffect(() => {
    if (!originalImage || !imageMeta) {
      return;
    }

    let cancelled = false;
    const runChecks = async () => {
      setChecks({
        face: { status: "checking", message: "Scanning for face prominence…" },
        distortion: { status: "checking", message: "Assessing crop balance & resolution…" },
      });

      const [face, distortion] = await Promise.all([
        detectFaceVisibility(originalImage, imageMeta),
        Promise.resolve(evaluateDistortion(imageMeta)),
      ]);

      if (cancelled) return;
      setChecks({ face, distortion });
    };

    runChecks();
    return () => {
      cancelled = true;
    };
  }, [originalImage, imageMeta]);

  const vibeNarrative = useMemo(() => {
    if (!selectedTags.length && !customPrompt) {
      return "Dial in your professional energy using the sliders and toggles.";
    }

    const tagSummary = selectedTags.length
      ? `Anchoring on ${selectedTags.join(", ")}`
      : "";
    const prompt = customPrompt.trim()
      ? `Custom vibe note: “${customPrompt.trim()}”`
      : "";

    return [tagSummary, prompt].filter(Boolean).join(" · ");
  }, [customPrompt, selectedTags]);

  const handleDownload = useCallback(async () => {
    if (!originalImage || isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadCinematicSquare(originalImage, style, normalizedIntensity, `${fileName || "linkedin-cinematic"}-400x400`);
    } catch (error) {
      setFeedback("Download failed — please try again or re-upload the image.");
    } finally {
      setIsDownloading(false);
    }
  }, [fileName, isDownloading, normalizedIntensity, originalImage, style]);

  return (
    <main className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-8 px-6 pb-16 pt-12 sm:px-10 lg:px-12">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Vibe Coder — LinkedIn Portrait Lab
          </h1>
          <span
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition",
              badge.tone === "success" && "badge-glow bg-emerald-500/15 text-emerald-200",
              badge.tone === "warn" && "bg-amber-500/10 text-amber-200",
              badge.tone === "danger" && "bg-rose-500/15 text-rose-200",
              badge.tone === "neutral" && "bg-slate-500/10 text-slate-200",
              badge.tone === "idle" && "bg-slate-700/30 text-slate-300",
            )}
          >
            <span className="text-lg">🛡</span>
            {badge.label}
          </span>
        </div>
        <p className="max-w-3xl text-sm text-slate-300 md:text-base">{badge.description}</p>
      </div>

      <section className="glass-panel upload-gradient relative overflow-hidden rounded-3xl p-6 shadow-xl sm:p-8">
        <div className="grid gap-6 md:grid-cols-[1.4fr_1fr] md:items-center">
          <div className="flex flex-col gap-4">
            <p className="text-base font-medium uppercase tracking-[0.2em] text-slate-200/70">
              Upload Zone
            </p>
            <label
              htmlFor="upload-input"
              onDragOver={(event) => event.preventDefault()}
              onDragEnter={onDragEnter}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              className={cn(
                "group relative flex h-40 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed transition-all duration-200",
                isDragActive
                  ? "border-cyan-300/60 bg-cyan-500/10"
                  : "border-slate-500/40 hover:border-cyan-200/60 hover:bg-cyan-400/5",
              )}
            >
              <input
                id="upload-input"
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={onInputChange}
              />
              <span className="rounded-full bg-slate-900/70 px-4 py-1 text-xs font-semibold uppercase tracking-wide text-slate-200">
                Drag & drop photo
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full bg-cyan-500 px-5 py-2 text-sm font-semibold text-slate-900 shadow-lg shadow-cyan-500/30 transition hover:bg-cyan-400"
              >
                Browse Files
              </button>
              <span className="text-xs text-slate-300/90">
                We generate a local preview — nothing leaves your browser.
              </span>
            </label>
            {feedback && <p className="text-sm text-rose-300">{feedback}</p>}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300/80">
              <span className="rounded-full border border-slate-500/40 px-3 py-1">
                Selected file: <strong>{fileName ?? "—"}</strong>
              </span>
              <span className="rounded-full border border-slate-500/40 px-3 py-1">
                Source dimensions: <strong>{formatDimensions(imageMeta)}</strong>
              </span>
              <span className="rounded-full border border-slate-500/40 px-3 py-1">
                Export preset: <strong>400 × 400px JPEG</strong>
              </span>
            </div>
          </div>

          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex items-start gap-3 rounded-2xl border border-slate-500/40 bg-slate-950/40 px-4 py-3">
              <span className="text-lg">🎯</span>
              <div>
                <p className="font-semibold text-slate-100">
                  Face visibility
                  {checks.face.status === "checking" && <span className="ml-2 animate-pulse text-xs font-medium text-cyan-300">Checking…</span>}
                </p>
                <p className="text-slate-300">{checks.face.message}</p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-2xl border border-slate-500/40 bg-slate-950/40 px-4 py-3">
              <span className="text-lg">🧭</span>
              <div>
                <p className="font-semibold text-slate-100">
                  Crop & distortion
                  {checks.distortion.status === "checking" && <span className="ml-2 animate-pulse text-xs font-medium text-cyan-300">Checking…</span>}
                </p>
                <p className="text-slate-300">{checks.distortion.message}</p>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <section className="grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="glass-panel rounded-3xl border border-slate-600/30 p-6 shadow-inner shadow-black/50 sm:p-7">
          <div className="flex flex-col gap-6">
            <header className="flex flex-col gap-1">
              <h2 className="text-2xl font-semibold text-white">Vibe Coder Panel</h2>
              <p className="text-sm text-slate-300">
                Combine preset vibe tags, describe your professional energy, then dial in the cinematic mood.
              </p>
            </header>

            <div className="flex flex-col gap-4">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                Preset Vibe Tags
              </p>
              <div className="flex flex-wrap gap-2.5">
                {vibeOptions.map((tag) => {
                  const isActive = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        "rounded-full px-4 py-2 text-sm font-medium transition",
                        isActive
                          ? "bg-cyan-500 text-slate-900 shadow-lg shadow-cyan-500/30"
                          : "bg-slate-800/80 text-slate-200 hover:bg-slate-700/80",
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <div className="rounded-2xl border border-slate-600/40 bg-slate-900/60 p-4 text-sm text-slate-300">
                {selectedTags.length ? (
                  <ul className="space-y-1">
                    {selectedTags.map((tag) => (
                      <li key={tag} className="flex items-start gap-2">
                        <span className="mt-0.5 text-cyan-300">•</span>
                        <span>
                          <strong className="mr-1 text-slate-100">{tag}:</strong>
                          {tagDescriptions[tag]}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Select at least one vibe tag to establish the baseline narrative.</p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <label className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                Custom prompt
              </label>
              <textarea
                value={customPrompt}
                onChange={(event) => setCustomPrompt(event.target.value)}
                placeholder="Describe your professional energy (e.g., “empathetic strategist with cinematic calm”)."
                className="h-28 resize-none rounded-2xl border border-slate-600/40 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
              <p className="text-xs text-slate-400">{vibeNarrative}</p>
            </div>

            <div className="flex flex-col gap-4">
              <label className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                Intensity
              </label>
              <div className="flex items-center gap-3 text-sm text-slate-300">
                <span>Subtle</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={intensity}
                  onChange={(event) => setIntensity(Number(event.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-700 accent-cyan-400"
                />
                <span>Dramatic</span>
                <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-cyan-200">
                  {intensity}%
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
                Cinematic style
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setStyle("tealOrange")}
                  className={cn(
                    "rounded-xl border border-slate-700/50 p-4 text-left text-sm transition",
                    style === "tealOrange"
                      ? "border-cyan-400 bg-cyan-500/10 shadow-lg shadow-cyan-500/20 text-cyan-100"
                      : "bg-slate-900/70 text-slate-200 hover:bg-slate-900/90",
                  )}
                >
                  <span className="text-lg">🌀</span>
                  <p className="mt-2 font-semibold">Teal / Orange</p>
                  <p className="text-xs text-slate-300">
                    Hollywood polish with crisp cool shadows and warm highlights.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setStyle("moodyNoir")}
                  className={cn(
                    "rounded-xl border border-slate-700/50 p-4 text-left text-sm transition",
                    style === "moodyNoir"
                      ? "border-emerald-400 bg-emerald-500/10 shadow-lg shadow-emerald-500/20 text-emerald-100"
                      : "bg-slate-900/70 text-slate-200 hover:bg-slate-900/90",
                  )}
                >
                  <span className="text-lg">🌌</span>
                  <p className="mt-2 font-semibold">Moody Noir</p>
                  <p className="text-xs text-slate-300">
                    Desaturated, contrasty, and cinematic with controlled highlights.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setStyle("goldenHour")}
                  className={cn(
                    "rounded-xl border border-slate-700/50 p-4 text-left text-sm transition",
                    style === "goldenHour"
                      ? "border-amber-400 bg-amber-500/10 shadow-lg shadow-amber-500/20 text-amber-100"
                      : "bg-slate-900/70 text-slate-200 hover:bg-slate-900/90",
                  )}
                >
                  <span className="text-lg">🌅</span>
                  <p className="mt-2 font-semibold">Golden Hour</p>
                  <p className="text-xs text-slate-300">
                    Warm sunset tones with luminous skin glow and soft contrast.
                  </p>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="glass-panel flex flex-col gap-6 rounded-3xl border border-slate-600/30 p-6 shadow-inner shadow-black/40 sm:p-7">
          <header className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-semibold text-white">Preview</h2>
              <p className="text-sm text-slate-300">Compare the original with the cinematic output side by side.</p>
            </div>
            <div className="text-right text-xs text-slate-400">
              <p>Export target</p>
              <p className="font-semibold text-slate-200">LinkedIn square (400 × 400px)</p>
            </div>
          </header>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-slate-700/40 bg-slate-900/60">
              {originalImage ? (
                <>
                  <NextImage
                    src={originalImage}
                    alt="Uploaded headshot preview"
                    fill
                    sizes="(max-width: 1024px) 50vw, 33vw"
                    className="object-contain"
                    unoptimized
                  />
                  <div className="absolute left-3 top-3 rounded-full bg-slate-900/80 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-slate-200">
                    Original
                  </div>
                </>
              ) : (
                <p className="text-center text-sm text-slate-400">Upload a portrait to begin.</p>
              )}
            </div>
            <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-slate-700/40 bg-slate-900/60">
              {originalImage ? (
                <>
                  <NextImage
                    src={originalImage}
                    alt="Cinematic output preview"
                    fill
                    sizes="(max-width: 1024px) 50vw, 33vw"
                    className="object-cover"
                    unoptimized
                    style={{ filter: previewLook.filter }}
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 mix-blend-soft-light"
                    style={{ background: previewLook.overlay, opacity: previewLook.overlayOpacity }}
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{
                      boxShadow: `inset 0 0 ${Math.round(300 * previewLook.vignetteStrength)}px rgba(0,0,0,${0.35 + previewLook.vignetteStrength * 0.45})`,
                    }}
                  />
                  <div className="absolute inset-6 rounded-[32px] border border-white/15"></div>
                  <div className="absolute left-3 top-3 rounded-full bg-cyan-500/20 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-cyan-100">
                    Cinematic Output
                  </div>
                  <div className="absolute bottom-3 right-3 rounded-full bg-slate-950/80 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-100">
                    LinkedIn Crop
                  </div>
                </>
              ) : (
                <p className="text-center text-sm text-slate-400">Your graded portrait will appear here.</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!originalImage || isDownloading}
            className={cn(
              "group relative inline-flex items-center justify-center gap-3 overflow-hidden rounded-full px-6 py-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-cyan-500/40",
              originalImage
                ? "bg-cyan-500 text-slate-900 hover:bg-cyan-400"
                : "cursor-not-allowed bg-slate-800 text-slate-500",
            )}
          >
            <span className="text-lg">⬇️</span>
            Download 400×400 · Use on LinkedIn
            {isDownloading && (
              <span className="absolute inset-0 animate-pulse bg-white/20" aria-hidden />
            )}
          </button>
        </div>
      </section>
    </main>
  );
}
