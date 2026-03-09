const editorCanvas = document.getElementById("editorCanvas");
const editorCtx = editorCanvas.getContext("2d");

const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const jumpInput = document.getElementById("jumpInput");
const jumpBtn = document.getElementById("jumpBtn");
const clearBtn = document.getElementById("clearBtn");
const counter = document.getElementById("counter");
const statusEl = document.getElementById("status");
const brushSizeInput = document.getElementById("brushSize");
const brushSizeValue = document.getElementById("brushSizeValue");

const MAX_VIEW_LONGEST_SIDE = 1024;

const imageElement = new Image();
const maskCanvas = document.createElement("canvas");
const maskCtx = maskCanvas.getContext("2d");
const previewCanvas = document.createElement("canvas");
const previewCtx = previewCanvas.getContext("2d");
const brushCursor = document.createElement("div");
brushCursor.className = "brush-cursor";
document.body.appendChild(brushCursor);

let imageList = [];
let currentIndex = 0;
let isDrawing = false;
let lastPoint = null;
let originalImageWidth = 0;
let originalImageHeight = 0;

function getBrushCursorDiameter() {
  const brushSize = Number(brushSizeInput.value);
  const rect = editorCanvas.getBoundingClientRect();
  if (editorCanvas.width === 0 || rect.width === 0) {
    return brushSize;
  }
  const scale = rect.width / editorCanvas.width;
  return brushSize * scale;
}

function updateBrushCursorSize() {
  const diameter = getBrushCursorDiameter();
  brushCursor.style.width = `${diameter}px`;
  brushCursor.style.height = `${diameter}px`;
}

function setBrushSize(value) {
  const minBrush = Number(brushSizeInput.min || 1);
  const maxBrush = Number(brushSizeInput.max || 100);
  const clamped = Math.max(minBrush, Math.min(maxBrush, value));
  brushSizeInput.value = String(clamped);
  brushSizeValue.textContent = String(clamped);
  updateBrushCursorSize();
}

function adjustBrushSize(delta) {
  const current = Number(brushSizeInput.value);
  setBrushSize(current + delta);
}

function showBrushCursor(event) {
  if (event.pointerType === "touch") {
    return;
  }
  updateBrushCursorSize();
  brushCursor.style.display = "block";
  brushCursor.style.left = `${event.clientX}px`;
  brushCursor.style.top = `${event.clientY}px`;
}

function hideBrushCursor() {
  brushCursor.style.display = "none";
}

function setStatus(message) {
  statusEl.textContent = message;
}

function updateCounter() {
  if (imageList.length === 0) {
    counter.textContent = "0 / 0";
    jumpInput.value = "1";
    return;
  }
  counter.textContent = `${currentIndex + 1} / ${imageList.length}`;
  jumpInput.value = String(currentIndex + 1);
}

function clampIndex(index) {
  if (imageList.length === 0) {
    return 0;
  }
  return Math.max(0, Math.min(imageList.length - 1, index));
}

function getCurrentFilename() {
  return imageList[currentIndex] || "";
}

function drawComposite() {
  if (!imageElement.complete || !imageElement.naturalWidth) {
    return;
  }

  editorCtx.clearRect(0, 0, editorCanvas.width, editorCanvas.height);
  editorCtx.drawImage(imageElement, 0, 0, editorCanvas.width, editorCanvas.height);

  previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  previewCtx.drawImage(maskCanvas, 0, 0);
  previewCtx.globalCompositeOperation = "source-in";
  previewCtx.fillStyle = "#ff0000";
  previewCtx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);
  previewCtx.globalCompositeOperation = "source-over";

  editorCtx.save();
  editorCtx.globalAlpha = 0.65;
  editorCtx.drawImage(previewCanvas, 0, 0);
  editorCtx.restore();
}

function resetMask() {
  maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
}

function setCanvasSize(width, height) {
  editorCanvas.width = width;
  editorCanvas.height = height;
  maskCanvas.width = width;
  maskCanvas.height = height;
  previewCanvas.width = width;
  previewCanvas.height = height;
}

function getViewSize(width, height) {
  const longestSide = Math.max(width, height);
  if (longestSide <= MAX_VIEW_LONGEST_SIDE) {
    return { width, height };
  }

  const scale = MAX_VIEW_LONGEST_SIDE / longestSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function fetchImageList() {
  const response = await fetch("/api/images");
  if (!response.ok) {
    throw new Error("Failed to load image list");
  }
  const payload = await response.json();
  imageList = payload.images || [];
  currentIndex = clampIndex(currentIndex);
  updateCounter();
}

function getCanvasPoint(event) {
  const rect = editorCanvas.getBoundingClientRect();
  const scaleX = editorCanvas.width / rect.width;
  const scaleY = editorCanvas.height / rect.height;

  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

function drawStroke(fromPoint, toPoint) {
  const brushSize = Number(brushSizeInput.value);
  maskCtx.strokeStyle = "white";
  maskCtx.lineCap = "round";
  maskCtx.lineJoin = "round";
  maskCtx.lineWidth = brushSize;

  maskCtx.beginPath();
  maskCtx.moveTo(fromPoint.x, fromPoint.y);
  maskCtx.lineTo(toPoint.x, toPoint.y);
  maskCtx.stroke();
}

function startDraw(event) {
  if (!imageList.length) {
    return;
  }
  showBrushCursor(event);
  isDrawing = true;
  const point = getCanvasPoint(event);
  lastPoint = point;
  drawStroke(point, point);
  drawComposite();
}

function moveDraw(event) {
  showBrushCursor(event);
  if (!isDrawing || !lastPoint) {
    return;
  }
  const point = getCanvasPoint(event);
  drawStroke(lastPoint, point);
  lastPoint = point;
  drawComposite();
}

function stopDraw() {
  isDrawing = false;
  lastPoint = null;
}

async function loadExistingMask(filename) {
  try {
    const response = await fetch(`/api/mask/${encodeURIComponent(filename)}`);
    if (!response.ok) {
      resetMask();
      return;
    }

    const blob = await response.blob();
    const maskImage = await createImageBitmap(blob);

    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = maskCanvas.width;
    tempCanvas.height = maskCanvas.height;
    const tempCtx = tempCanvas.getContext("2d");
    tempCtx.imageSmoothingEnabled = false;
    tempCtx.drawImage(maskImage, 0, 0, tempCanvas.width, tempCanvas.height);

    const imageData = tempCtx.getImageData(0, 0, tempCanvas.width, tempCanvas.height);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const value = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (value >= 128) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
      } else {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      }
    }
    maskCtx.putImageData(imageData, 0, 0);
  } catch {
    resetMask();
  }
}

async function loadImageAt(index) {
  if (imageList.length === 0) {
    setStatus("No supported images found in input directory.");
    return;
  }

  currentIndex = clampIndex(index);
  updateCounter();
  const filename = getCurrentFilename();
  setStatus(`Loading ${filename}…`);

  imageElement.src = `/api/image/${encodeURIComponent(filename)}?t=${Date.now()}`;

  await new Promise((resolve, reject) => {
    imageElement.onload = resolve;
    imageElement.onerror = reject;
  });

  originalImageWidth = imageElement.naturalWidth;
  originalImageHeight = imageElement.naturalHeight;
  const viewSize = getViewSize(originalImageWidth, originalImageHeight);

  setCanvasSize(viewSize.width, viewSize.height);
  resetMask();
  await loadExistingMask(filename);
  drawComposite();
  setStatus(`Editing: ${filename}`);
}

async function saveMask() {
  if (!imageList.length) {
    return;
  }

  const filename = getCurrentFilename();
  setStatus(`Saving ${filename}…`);

  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = originalImageWidth;
  exportCanvas.height = originalImageHeight;
  const exportCtx = exportCanvas.getContext("2d");
  exportCtx.imageSmoothingEnabled = false;
  exportCtx.fillStyle = "black";
  exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  exportCtx.drawImage(maskCanvas, 0, 0, exportCanvas.width, exportCanvas.height);

  const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, "image/png"));

  if (!blob) {
    setStatus("Failed to serialize mask.");
    return;
  }

  const formData = new FormData();
  formData.append("filename", filename);
  formData.append("mask", blob, `${filename}.png`);

  const response = await fetch("/api/save-mask", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({ error: "Unknown error" }));
    setStatus(`Save failed: ${payload.error || "Unknown error"}`);
    return;
  }

  setStatus(`Saved mask: ${filename}`);
}

async function navigateWithAutoSave(targetIndex) {
  if (!imageList.length) {
    return;
  }

  await saveMask();
  await loadImageAt(targetIndex);
}

async function jumpToImageNumber() {
  if (!imageList.length) {
    return;
  }

  const requestedNumber = Number(jumpInput.value);
  if (!Number.isFinite(requestedNumber) || !Number.isInteger(requestedNumber)) {
    setStatus("Invalid image number.");
    jumpInput.value = String(currentIndex + 1);
    return;
  }

  const targetNumber = Math.max(1, Math.min(imageList.length, requestedNumber));
  const targetIndex = targetNumber - 1;

  if (targetIndex === currentIndex) {
    jumpInput.value = String(currentIndex + 1);
    return;
  }

  await navigateWithAutoSave(targetIndex);
}

prevBtn.addEventListener("click", async () => {
  await navigateWithAutoSave(currentIndex - 1);
});

nextBtn.addEventListener("click", async () => {
  await navigateWithAutoSave(currentIndex + 1);
});

jumpBtn.addEventListener("click", async () => {
  await jumpToImageNumber();
});

jumpInput.addEventListener("keydown", async (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    await jumpToImageNumber();
  }
});

clearBtn.addEventListener("click", () => {
  if (!imageList.length) {
    return;
  }
  resetMask();
  drawComposite();
  setStatus("Mask cleared. It will be auto-saved when you navigate.");
});

brushSizeInput.addEventListener("input", () => {
  setBrushSize(Number(brushSizeInput.value));
});

editorCanvas.addEventListener("pointerdown", startDraw);
editorCanvas.addEventListener("pointermove", moveDraw);
editorCanvas.addEventListener("pointerup", stopDraw);
editorCanvas.addEventListener("pointerenter", showBrushCursor);
editorCanvas.addEventListener("pointerleave", () => {
  stopDraw();
  hideBrushCursor();
});
editorCanvas.addEventListener("pointercancel", () => {
  stopDraw();
  hideBrushCursor();
});

window.addEventListener("resize", updateBrushCursorSize);

window.addEventListener("keydown", async (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  const key = event.key.toLowerCase();

  if (event.key === "ArrowLeft" || key === "a") {
    event.preventDefault();
    await navigateWithAutoSave(currentIndex - 1);
  } else if (event.key === "ArrowRight" || key === "d") {
    event.preventDefault();
    await navigateWithAutoSave(currentIndex + 1);
  } else if (key === "q") {
    event.preventDefault();
    adjustBrushSize(-10);
  } else if (key === "e") {
    event.preventDefault();
    adjustBrushSize(10);
  }
});

async function init() {
  try {
    await fetchImageList();
    updateCounter();
    await loadImageAt(0);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Failed to initialize app.");
  }
}

init();
