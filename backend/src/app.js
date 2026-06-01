import express from "express";
import cors from "cors";
import morgan from "morgan";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import path from "path";
import { fileURLToPath } from "url";

import {
  getLatestSensorData,
  getMqttConfig,
  getMqttState,
  getRecentSensorData,
  getSensorSnapshot,
  publishMqttMessage,
} from "./services/mqtt.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, ".env") });

const app = express();

app.use(cors());
app.use(morgan("dev"));
app.use(express.json());
app.use(cookieParser());

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "sepsense-backend",
    mqtt: getMqttState().status,
  });
});

app.get("/api/mqtt/status", (req, res) => {
  res.json({
    config: getMqttConfig(),
    state: getMqttState(),
  });
});

app.get("/api/sensor/latest", (req, res) => {
  const latestSensorData = getLatestSensorData();
  const sensorSnapshot = getSensorSnapshot();

  if (!latestSensorData) {
    return res.status(200).json({
      data: null,
      message: "Belum ada data sensor yang diterima dari MQTT broker.",
      sensors: sensorSnapshot,
    });
  }

  return res.json({
    data: latestSensorData,
    sensors: sensorSnapshot,
  });
});

app.get("/api/sensor/history", (req, res) => {
  const limit = Number(req.query.limit) || 20;

  res.json({
    data: getRecentSensorData(limit),
  });
});

app.post("/api/mqtt/publish", async (req, res) => {
  const { topic, message } = req.body;

  if (!topic || message === undefined) {
    return res.status(400).json({
      message: "Request body harus berisi topic dan message.",
    });
  }

  await publishMqttMessage(topic, message);

  res.status(202).json({
    message: "Pesan MQTT berhasil dikirim.",
    topic,
  });
});

export { app };
