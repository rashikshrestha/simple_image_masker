const editorCanvas = document.getElementById("editorCanvas");
const editorCtx = editorCanvas.getContext("2d");

const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const clearBtn = document.getElementById("clearBtn");
const counter = document.getElementById("counter");
const statusEl = document.getElementById("status");
const brushSizeInput = document.getElementById("brushSize");
const brushSizeValue = document.getElementById("brushSizeValue");

const imageElement = new Image();
const maskCanvas = document.createElement("canvas");
const maskCtx = maskCanvas.getContext("2d");

let imageList = [];
let currentIndex = 0;
let isDrawing = false;
let lastPoint = null;

function setStatus(message) {
  statusEl.textContent = message;
}

function updateCounter() {
  if (imageList.length === 0) {
    counter.textContent = "0 / 0";
    return;
  }
  counter.textContent = `${currentIndex + 1} / ${imageList.length}`;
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
  editorCtx.drawImage(imageElement, 0, 0);

  editorCtx.save();
  editorCtx.globalAlpha = 0.45;
  editorCtx.drawImage(maskCanvas, 0, 0);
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
  isDrawing = true;
  const point = getCanvasPoint(event);
  lastPoint = point;
  drawStroke(point, point);
  drawComposite();
}

function moveDraw(event) {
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
    tempCtx.drawImage(maskImage, 0, 0, tempCanvas.width, tempCanvas.height);

    const imageData = tempCtx.getImageData(0, 0, tempCanvas.width, tempCanvas.height);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const value = data[i];
      if (value > 0) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
      } else {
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

  setCanvasSize(imageElement.naturalWidth, imageElement.naturalHeight);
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
  exportCanvas.width = maskCanvas.width;
  exportCanvas.height = maskCanvas.height;
  const exportCtx = exportCanvas.getContext("2d");
  exportCtx.fillStyle = "black";
  exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  exportCtx.drawImage(maskCanvas, 0, 0);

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

prevBtn.addEventListener("click", async () => {
  await navigateWithAutoSave(currentIndex - 1);
});

nextBtn.addEventListener("click", async () => {
  await navigateWithAutoSave(currentIndex + 1);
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
  brushSizeValue.textContent = brushSizeInput.value;
});

editorCanvas.addEventListener("pointerdown", startDraw);
editorCanvas.addEventListener("pointermove", moveDraw);
editorCanvas.addEventListener("pointerup", stopDraw);
editorCanvas.addEventListener("pointerleave", stopDraw);
editorCanvas.addEventListener("pointercancel", stopDraw);

window.addEventListener("keydown", async (event) => {
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    await navigateWithAutoSave(currentIndex - 1);
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    await navigateWithAutoSave(currentIndex + 1);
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
