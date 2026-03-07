import argparse
import os
from pathlib import Path

from flask import Flask, jsonify, render_template, request, send_from_directory
from PIL import Image, ImageFilter

SUPPORTED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff", ".webp"}
LOSSY_EXTENSIONS = {".jpg", ".jpeg", ".webp"}


def create_app(input_dir: Path, output_dir: Path) -> Flask:
    app = Flask(__name__)

    input_dir = input_dir.resolve()
    output_dir = output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    def list_images() -> list[str]:
        files = []
        for name in sorted(os.listdir(input_dir)):
            path = input_dir / name
            if path.is_file() and path.suffix.lower() in SUPPORTED_EXTENSIONS:
                files.append(name)
        return files

    def validate_filename(filename: str) -> Path:
        candidate = (input_dir / filename).resolve()
        try:
            candidate.relative_to(input_dir)
        except ValueError:
            raise ValueError("Invalid filename path")
        if not candidate.exists() or not candidate.is_file():
            raise FileNotFoundError("Image not found")
        if candidate.suffix.lower() not in SUPPORTED_EXTENSIONS:
            raise ValueError("Unsupported image extension")
        return candidate

    def get_mask_path(image_path: Path) -> Path:
        if image_path.suffix.lower() in LOSSY_EXTENSIONS:
            return output_dir / f"{image_path.stem}.png"
        return output_dir / image_path.name

    @app.route("/")
    def index():
        return render_template("index.html")

    @app.route("/api/images", methods=["GET"])
    def api_images():
        return jsonify({"images": list_images()})

    @app.route("/api/image/<path:filename>", methods=["GET"])
    def api_image(filename: str):
        validate_filename(filename)
        return send_from_directory(input_dir, filename)

    @app.route("/api/mask/<path:filename>", methods=["GET"])
    def api_mask(filename: str):
        image_path = validate_filename(filename)
        mask_path = get_mask_path(image_path)
        if not mask_path.exists():
            return jsonify({"error": "Mask not found"}), 404
        return send_from_directory(output_dir, mask_path.name)

    @app.route("/api/save-mask", methods=["POST"])
    def api_save_mask():
        filename = request.form.get("filename", "").strip()
        uploaded_mask = request.files.get("mask")

        if not filename:
            return jsonify({"error": "Missing filename"}), 400
        if uploaded_mask is None:
            return jsonify({"error": "Missing mask file"}), 400

        image_path = validate_filename(filename)
        output_path = get_mask_path(image_path)

        with Image.open(uploaded_mask.stream) as mask:
            binary_mask = mask.convert("L").point(lambda pixel: 255 if pixel >= 128 else 0)
            binary_mask = binary_mask.filter(ImageFilter.MedianFilter(size=3))
            binary_mask = binary_mask.point(lambda pixel: 255 if pixel >= 128 else 0)
            if output_path.suffix.lower() == ".png":
                binary_mask.save(output_path, format="PNG")
            elif output_path.suffix.lower() == ".bmp":
                binary_mask.save(output_path, format="BMP")
            elif output_path.suffix.lower() in {".tif", ".tiff"}:
                binary_mask.save(output_path, format="TIFF", compression="tiff_lzw")
            else:
                binary_mask.save(output_path)

        return jsonify({"ok": True, "saved": output_path.name})

    return app


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Interactive image mask generator web app")
    parser.add_argument("--input-dir", required=True, help="Directory containing source images")
    parser.add_argument("--output-dir", required=True, help="Directory where masks are written")
    parser.add_argument("--host", default="127.0.0.1", help="Host to bind")
    parser.add_argument("--port", type=int, default=5000, help="Port to bind")
    parser.add_argument("--debug", action="store_true", help="Enable Flask debug mode")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    input_dir = Path(args.input_dir)
    output_dir = Path(args.output_dir)

    if not input_dir.exists() or not input_dir.is_dir():
        raise SystemExit(f"Input directory does not exist or is not a directory: {input_dir}")

    app = create_app(input_dir=input_dir, output_dir=output_dir)
    app.run(host=args.host, port=args.port, debug=args.debug)


if __name__ == "__main__":
    main()
