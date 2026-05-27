import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import { app } from "./app.js";
import { connectMqtt, getMqttConfig } from "./services/mqtt.service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, ".env") });

const port = Number(process.env.PORT || 5000);

connectMqtt();

app.listen(port, () => {
  const mqttConfig = getMqttConfig();

  console.log(`Server is running on port ${port}`);
  console.log(`MQTT broker: ${mqttConfig.brokerUrl}`);
  console.log(`MQTT sensor topic: ${mqttConfig.sensorTopic}`);
});
