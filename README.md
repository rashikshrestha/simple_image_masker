# Image Masker WebApp

A lightweight local web app for creating black-and-white masks for images in a folder.

## Features

- Loads images from an input directory, one by one
- Lets you paint a mask using a brush in the browser
- Saves each mask to a separate output directory
- Uses the same filename for lossless image types; for `.jpg/.jpeg/.webp` inputs, saves as `.png` with the same stem to avoid compression noise
- Re-opens existing masks if already saved
- Auto-saves current mask when navigating with Previous/Next
- Large images are downscaled for editing (max longest side: `1024`) to improve performance

## Setup

1. Create and activate a Python environment
2. Install dependencies:

```bash
pip install -r requirements.txt
```

## Run

```bash
python app.py --input-dir /path/to/input_images --output-dir /path/to/output_masks
```

Then open `http://127.0.0.1:5000`.

## Controls

- Draw: click/drag on image
- Brush size: slider in toolbar
- Previous/Next image: buttons or left/right arrows (auto-saves current mask first)
- Jump to image: enter number and press `Go` (or `Enter`) to jump directly (auto-saves current mask first)
- Clear mask: reset current mask to black

## Output format

- Mask pixels are binary (`0` or `255`) grayscale
- Mask file is saved in output directory:
	- `.png` for `.jpg/.jpeg/.webp` inputs (same stem)
	- same filename for other supported formats
- Masks are saved at the original image resolution (not the downscaled editor view)

# ToDos
- Jump to specific image
- mask bottom bar
- invert brush
- view only mode