import mqtt from "mqtt";

const mqttUrl =
  process.env.MQTT_URL ||
  `mqtt://${process.env.MQTT_HOST || "localhost"}:${process.env.MQTT_PORT || 1883}`;
const mqttUsername = process.env.MQTT_USERNAME || undefined;
const mqttPassword = process.env.MQTT_PASSWORD || undefined;
const sensorTopic = process.env.MQTT_SENSOR_TOPIC || "sepsense/mpu6050/data";
const commandTopic =
  process.env.MQTT_COMMAND_TOPIC || "sepsense/mpu6050/command";
const recentLimit = Number(process.env.MQTT_RECENT_LIMIT || 50);

const mqttState = {
  status: "disconnected",
  lastConnectedAt: null,
  lastMessageAt: null,
  lastError: null,
  subscribedTopic: sensorTopic,
  brokerUrl: mqttUrl,
};

let mqttClient = null;
let latestSensorData = null;
const recentSensorData = [];

function normalizePayload(payload) {
  const textPayload = payload.toString("utf8").trim();

  if (!textPayload) {
    return null;
  }

  try {
    return JSON.parse(textPayload);
  } catch {
    return { raw: textPayload };
  }
}

function storeSensorReading(topic, payload) {
  const parsedPayload = normalizePayload(payload);

  if (parsedPayload === null) {
    return;
  }

  const sensorType = resolveSensorType(topic, parsedPayload);
  const sensorDefinition = getSensorDefinition(sensorType);

  const reading = {
    topic,
    sensorType,
    sensorLabel: sensorDefinition.label,
    receivedAt: new Date().toISOString(),
    ...parsedPayload,
  };

  latestSensorDataBySensor[sensorType] = reading;
  recentSensorData.unshift(reading);

  if (recentSensorData.length > recentLimit) {
    recentSensorData.length = recentLimit;
  }

  mqttState.lastMessageAt = reading.receivedAt;
}

function connectMqtt() {
  if (mqttClient) {
    return mqttClient;
  }

  mqttClient = mqtt.connect(mqttUrl, {
    username: mqttUsername,
    password: mqttPassword,
    reconnectPeriod: 5000,
    connectTimeout: 10000,
  });

  mqttClient.on("connect", () => {
    mqttState.status = "connected";
    mqttState.lastConnectedAt = new Date().toISOString();
    mqttState.lastError = null;

    mqttClient.subscribe(sensorTopic, (error) => {
      if (error) {
        mqttState.lastError = error.message;
        mqttState.status = "connected-with-subscribe-error";
        return;
      }

      mqttState.subscribedTopic = sensorTopic;
    });
  });

  mqttClient.on("reconnect", () => {
    mqttState.status = "reconnecting";
  });

  mqttClient.on("offline", () => {
    mqttState.status = "offline";
  });

  mqttClient.on("error", (error) => {
    mqttState.status = "error";
    mqttState.lastError = error.message;
  });

  mqttClient.on("message", (topic, payload) => {
    if (topic === sensorTopic) {
      storeSensorReading(topic, payload);
    }
  });

  return mqttClient;
}

function getMqttState() {
  return {
    ...mqttState,
    subscribedTopics: [...mqttState.subscribedTopics],
  };
}

function getMqttConfig() {
  return {
    brokerUrl: mqttUrl,
    sensorTopic,
    commandTopic,
  };
}

function getLatestSensorData() {
  return latestSensorData ? { ...latestSensorData } : null;
}

function getRecentSensorData(limit = 20) {
  return recentSensorData
    .slice(0, Math.max(1, limit))
    .map((entry) => ({ ...entry }));
}

function publishMqttMessage(topic = commandTopic, message) {
  const client = mqttClient || connectMqtt();

  return new Promise((resolve, reject) => {
    if (!client.connected) {
      reject(new Error("MQTT client belum terhubung ke broker."));
      return;
    }

    const payload =
      typeof message === "string" ? message : JSON.stringify(message);

    client.publish(topic, payload, { qos: 0 }, (error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve({ topic, payload });
    });
  });
}

export {
  commandTopic,
  connectMqtt,
  getLatestSensorData,
  getMqttConfig,
  getMqttState,
  getRecentSensorData,
  publishMqttMessage,
};
