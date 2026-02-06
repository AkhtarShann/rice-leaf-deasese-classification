import Disease from '../models/Disease.js';
import path from 'path';
import { fileURLToPath } from 'url';
import FormData from 'form-data';
import fs from 'fs';
import axios from 'axios';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Flask ML backend URL (use 5001 by default to avoid conflict with Node)
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';

/**
 * ARCHITECTURE FLOW:
 * 1. React sends image to Node/Express (/api/disease/upload)
 * 2. Node saves image locally and forwards to Flask (/predict)
 * 3. Flask returns prediction (disease name, confidence, description, treatment)
 * 4. Node saves prediction result to MongoDB
 * 5. Node returns saved record to React
 * 
 * Flask does ONLY ML prediction. Node handles MongoDB storage.
 */

/**
 * Forward image to Flask ML backend for prediction
 * @param {string} imagePath - Absolute path to image file
 * @returns {object} - Prediction result {diseaseName, confidence, description, treatment}
 */
const callMLBackend = async (imagePath) => {
  try {
    const formData = new FormData();
    formData.append('image', fs.createReadStream(imagePath));

    const response = await axios.post(`${ML_SERVICE_URL}/predict`, formData, {
      headers: formData.getHeaders(),
      timeout: 30000,
    });

    console.log(`✓ ML prediction received: ${response.data.diseaseName} (${response.data.confidence}%)`);
    return response.data;
  } catch (error) {
    console.error(`✗ ML backend error: ${error.message}`);
    throw new Error(`ML prediction failed: ${error.message}`);
  }
};

/**
 * @desc    Upload image and detect disease
 * @route   POST /api/disease/upload
 * @access  Private
 * 
 * Flow:
 * 1. User authenticated and image uploaded
 * 2. Image saved to backend/uploads
 * 3. Image forwarded to Flask for prediction
 * 4. Prediction result saved to MongoDB
 * 5. Response sent to frontend
 */
const uploadAndDetect = async (req, res) => {
  let imagePath = null;
  try {
    if (!req.file) {
      return res.status(400).json({ 
        success: false,
        message: 'Please upload an image' 
      });
    }

    // Image saved locally
    imagePath = path.join(__dirname, '..', 'uploads', req.file.filename);
    const relativeImagePath = `/uploads/${req.file.filename}`;

    console.log(`📤 Sending image to ML backend: ${req.file.filename}`);

    // Get prediction from Flask
    const prediction = await callMLBackend(imagePath);

    // Validate prediction response
    if (!prediction.diseaseName || !prediction.description) {
      throw new Error('Invalid prediction response from ML backend');
    }

    // Handle irrelevant images - don't save to database
    if (prediction.diseaseName === 'irrelevant_pics') {
      // Clean up the uploaded file
      if (fs.existsSync(imagePath)) {
        fs.unlinkSync(imagePath);
        console.log(`🗑 Cleaned up irrelevant image: ${imagePath}`);
      }

      // Return prediction without saving to database
      return res.status(200).json({
        success: true,
        data: {
          diseaseName: prediction.diseaseName,
          confidence: `${prediction.confidence}%`,
          description: prediction.description,
          treatment: prediction.treatment || 'No treatment information available',
          imagePath: null, // No image saved for irrelevant pics
        },
      });
    }

    // Save prediction result to MongoDB
    const diseaseRecord = await Disease.create({
      user: req.user._id,
      imagePath: relativeImagePath,
      diseaseName: prediction.diseaseName,
      confidence: `${prediction.confidence}%`,
      description: prediction.description,
      treatment: prediction.treatment || 'No treatment information available',
    });

    console.log(`✓ Disease record saved to MongoDB: ${diseaseRecord._id}`);

    // Return saved record to frontend
    res.status(201).json({
      success: true,
      data: diseaseRecord,
    });

  } catch (error) {
    console.error(`✗ Upload and detect error: ${error.message}`);
    
    // Clean up uploaded file if error occurs
    if (imagePath && fs.existsSync(imagePath)) {
      fs.unlinkSync(imagePath);
      console.log(`🗑 Cleaned up failed upload: ${imagePath}`);
    }

    res.status(500).json({ 
      success: false,
      message: error.message || 'Disease detection failed' 
    });
  }
};

/**
 * @desc    Get all user's disease records (history)
 * @route   GET /api/disease/history
 * @access  Private
 */
const getDiseaseHistory = async (req, res) => {
  try {
    const diseases = await Disease.find({ user: req.user._id }).sort({ createdAt: -1 });

    res.json({
      success: true,
      count: diseases.length,
      data: diseases,
    });
  } catch (error) {
    res.status(500).json({ 
      success: false,
      message: error.message 
    });
  }
};

/**
 * @desc    Get single disease record by ID
 * @route   GET /api/disease/:id
 * @access  Private
 */
const getDiseaseById = async (req, res) => {
  try {
    const disease = await Disease.findById(req.params.id);

    if (!disease) {
      return res.status(404).json({ 
        success: false,
        message: 'Disease record not found' 
      });
    }

    // Check if user owns this record
    if (disease.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false,
        message: 'Not authorized to view this record' 
      });
    }

    res.json({
      success: true,
      data: disease,
    });
  } catch (error) {
    res.status(500).json({ 
      success: false,
      message: error.message 
    });
  }
};

/**
 * @desc    Delete disease record
 * @route   DELETE /api/disease/:id
 * @access  Private
 */
const deleteDisease = async (req, res) => {
  try {
    const disease = await Disease.findById(req.params.id);

    if (!disease) {
      return res.status(404).json({ 
        success: false,
        message: 'Disease record not found' 
      });
    }

    // Check if user owns this record
    if (disease.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false,
        message: 'Not authorized to delete this record' 
      });
    }

    await disease.deleteOne();

    res.json({
      success: true,
      message: 'Disease record deleted successfully',
    });
  } catch (error) {
    res.status(500).json({ 
      success: false,
      message: error.message 
    });
  }
};

export {
  uploadAndDetect,
  getDiseaseHistory,
  getDiseaseById,
  deleteDisease,
};