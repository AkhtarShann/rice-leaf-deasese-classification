from flask import Flask, request, jsonify
from flask_cors import CORS
from tensorflow.keras.models import load_model
from PIL import Image
import numpy as np
import io

app = Flask(__name__)
CORS(app)

# ---------- CONFIG ----------
MODEL_PATH = "./rice_model.h5"
IMG_SIZE = (224, 224)

CLASSES = [
    'bacterial_leaf_blight',
    'brown_spot',
    'healthy',
    'irrelevant_pics',
    'leaf_blast',
    'leaf_scald',
    'narrow_brown_spot'
]
# ----------------------------

# Load model
try:
    model = load_model(MODEL_PATH)
    print("✓ Model loaded successfully")
except Exception as e:
    print(f"⚠ Model loading failed: {e}")
    model = None

# ---------- Disease Info ----------
disease_info = {
    'bacterial_leaf_blight': {
        'description': 'Bacterial disease causing yellow-brown streaks on leaf edges.',
        'treatment': 'Use resistant varieties and avoid excess nitrogen.'
    },
    'brown_spot': {
        'description': 'Fungal disease producing brown spots on leaves.',
        'treatment': 'Apply Mancozeb or Carbendazim.'
    },
    'healthy': {
        'description': 'Leaf is healthy with no visible disease symptoms.',
        'treatment': 'No treatment required.'
    },
    'irrelevant_pics': {
        'description': 'Image does not contain a rice leaf.',
        'treatment': 'Upload a clear rice leaf image.'
    },
    'leaf_blast': {
        'description': 'Fungal disease with diamond-shaped lesions.',
        'treatment': 'Apply Tricyclazole fungicide.'
    },
    'leaf_scald': {
        'description': 'Fungal disease causing large irregular lesions.',
        'treatment': 'Use certified seeds and crop rotation.'
    },
    'narrow_brown_spot': {
        'description': 'Long narrow brown streaks on leaves.',
        'treatment': 'Apply Propiconazole fungicide.'
    }
}

# ---------- Image preprocessing ----------
def preprocess_image(image_bytes):
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    img = img.resize(IMG_SIZE)
    img_array = np.array(img, dtype=np.float32) / 255.0  # ✅ FIXED
    img_array = np.expand_dims(img_array, axis=0)
    return img_array

# ---------- Health ----------
@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "status": "running",
        "model_loaded": model is not None
    }), 200

# ---------- Prediction ----------
@app.route("/predict", methods=["POST"])
def predict():
    try:
        if "image" not in request.files:
            return jsonify({"error": "No image uploaded"}), 400

        if model is None:
            return jsonify({"error": "Model not loaded. Please check server logs."}), 500

        image_bytes = request.files["image"].read()
        img_array = preprocess_image(image_bytes)

        prediction = model.predict(img_array, verbose=0)[0]
        class_index = int(np.argmax(prediction))
        confidence = float(prediction[class_index]) * 100

        disease = CLASSES[class_index]
        info = disease_info.get(disease, {})

        # Ensure required fields are never empty
        description = info.get("description", "")
        treatment = info.get("treatment", "")
        
        if not description:
            description = f"Disease identified as {disease}. Please consult an agricultural expert."
        if not treatment:
            treatment = "Please consult with a local agricultural extension officer."

        return jsonify({
            "diseaseName": disease,
            "confidence": round(confidence, 2),
            "description": description,
            "treatment": treatment
        }), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ---------- Run ----------
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5001, debug=False)
