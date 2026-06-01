import dotenv from "dotenv";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { Server } from "socket.io";

import { app } from "./app.js";
import {
  connectMqtt,
  getLatestSensorData,
  getMqttConfig,
  getMqttState,
  getRecentSensorData,
  getSensorSnapshot,
  onMqttStateChange,
  onSensorUpdate,
} from "./services/mqtt.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, ".env") });

const port = Number(process.env.PORT || 5000);
const socketIoCorsOrigin = process.env.SOCKET_IO_CORS_ORIGIN || "*";
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: socketIoCorsOrigin,
  },
});

function buildDashboardSnapshot() {
  return {
    config: getMqttConfig(),
    state: getMqttState(),
    latest: getLatestSensorData(),
    sensors: getSensorSnapshot(),
    history: getRecentSensorData(12),
  };
}

onSensorUpdate((reading) => {
  io.emit("sensor:reading", {
    reading,
    snapshot: buildDashboardSnapshot(),
  });
});

onMqttStateChange((state) => {
  io.emit("mqtt:status", {
    state,
    config: getMqttConfig(),
  });
});

io.on("connection", (socket) => {
  socket.emit("dashboard:snapshot", buildDashboardSnapshot());
});

connectMqtt();

server.listen(port, () => {
  const mqttConfig = getMqttConfig();

  console.log(`Server is running on port ${port}`);
  console.log(`MQTT broker: ${mqttConfig.brokerUrl}`);
  console.log(`MQTT sensor topic: ${mqttConfig.sensorTopic}`);
});
