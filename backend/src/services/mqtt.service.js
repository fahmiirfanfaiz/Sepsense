import mqtt from "mqtt";
const mqttUrl =
  process.env.MQTT_URL ||
  `mqtt://${process.env.MQTT_HOST || "localhost"}:${process.env.MQTT_PORT || 1883}`;
const mqttUsername = process.env.MQTT_USERNAME || undefined;
const mqttPassword = process.env.MQTT_PASSWORD || undefined;
const defaultSensorTopics =
  process.env.MQTT_SENSOR_TOPICS ||
  process.env.MQTT_SENSOR_TOPIC ||
  "sepsense/+/data";
const sensorTopics = defaultSensorTopics
  .split(",")
  .map((topic) => topic.trim())
  .filter(Boolean);
const sensorTopic = sensorTopics[0] || "sepsense/mpu6050/data";
const commandTopic =
  process.env.MQTT_COMMAND_TOPIC || "sepsense/mpu6050/command";
const recentLimit = Number(process.env.MQTT_RECENT_LIMIT || 50);
const sensorUpdateListeners = new Set();
const mqttStateListeners = new Set();

const sensorDefinitions = {
  generic: { label: "Sensor Umum", icon: "•" },
  mpu6050: { label: "MPU6050", icon: "⇕" },
  mlx90614: { label: "MLX90614", icon: "°" },
  max30102: { label: "MAX30102", icon: "♥" },
};

const mqttState = {
  status: "disconnected",
  lastConnectedAt: null,
  lastMessageAt: null,
  lastError: null,
  subscribedTopics: [...sensorTopics],
  brokerUrl: mqttUrl,
};

let mqttClient = null;
let latestSensorData = null;
const latestSensorDataBySensor = {};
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

function normalizeSensorType(value) {
  if (!value) {
    return "generic";
  }

  const normalized = String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  if (normalized.includes("mpu6050")) return "mpu6050";
  if (normalized.includes("mlx90614")) return "mlx90614";
  if (normalized.includes("max30102")) return "max30102";

  return normalized || "generic";
}

function getSensorDefinition(sensorType) {
  return (
    sensorDefinitions[sensorType] || {
      label: sensorType || sensorDefinitions.generic.label,
      icon: sensorDefinitions.generic.icon,
    }
  );
}

function cloneReading(reading) {
  return reading ? { ...reading } : null;
}

function notifySensorUpdate(reading) {
  const clonedReading = cloneReading(reading);

  for (const listener of sensorUpdateListeners) {
    try {
      listener(clonedReading);
    } catch {
      // Ignore listener failures so MQTT processing keeps flowing.
    }
  }
}

function notifyMqttStateChange() {
  const state = getMqttState();

  for (const listener of mqttStateListeners) {
    try {
      listener(state);
    } catch {
      // Ignore listener failures so MQTT processing keeps flowing.
    }
  }
}

function onSensorUpdate(listener) {
  sensorUpdateListeners.add(listener);

  return () => {
    sensorUpdateListeners.delete(listener);
  };
}

function onMqttStateChange(listener) {
  mqttStateListeners.add(listener);

  return () => {
    mqttStateListeners.delete(listener);
  };
}

function resolveSensorType(topic, payload) {
  const explicitSensorType =
    payload?.sensorType ||
    payload?.sensor ||
    payload?.deviceType ||
    payload?.type;

  if (explicitSensorType) {
    return normalizeSensorType(explicitSensorType);
  }

  const haystack = `${topic} ${JSON.stringify(payload)}`.toLowerCase();

  if (
    haystack.includes("max30102") ||
    haystack.includes("spo2") ||
    haystack.includes("heart rate")
  ) {
    return "max30102";
  }

  if (
    haystack.includes("mlx90614") ||
    haystack.includes("temperature") ||
    haystack.includes("ambient")
  ) {
    return "mlx90614";
  }

  if (
    haystack.includes("mpu6050") ||
    haystack.includes("accelerometer") ||
    haystack.includes("gyro") ||
    haystack.includes("accel")
  ) {
    return "mpu6050";
  }

  return "generic";
}

function mqttTopicMatches(filter, topic) {
  if (filter === topic) {
    return true;
  }

  const escapedFilter = filter
    .split("/")
    .map((part) => {
      if (part === "+") {
        return "[^/]+";
      }

      if (part === "#") {
        return ".*";
      }

      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");

  return new RegExp(`^${escapedFilter}$`).test(topic);
}

function storeSensorReading(topic, payload) {
  const parsedPayload = normalizePayload(payload);

  if (parsedPayload === null) {
    return;
  }

  const sensorType = resolveSensorType(topic, parsedPayload);
  const sensorDefinition = getSensorDefinition(sensorType);
  const receivedAt = new Date().toISOString();

  const reading = {
    topic,
    sensorType,
    sensorLabel: sensorDefinition.label,
    sensorIcon: sensorDefinition.icon,
    receivedAt,
    ...parsedPayload,
  };

  latestSensorData = reading;
  latestSensorDataBySensor[sensorType] = reading;
  recentSensorData.unshift(reading);

  if (recentSensorData.length > recentLimit) {
    recentSensorData.length = recentLimit;
  }

  mqttState.lastMessageAt = receivedAt;
  notifySensorUpdate(reading);
  notifyMqttStateChange();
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
    notifyMqttStateChange();

    mqttClient.subscribe(sensorTopics, (error) => {
      if (error) {
        mqttState.lastError = error.message;
        mqttState.status = "connected-with-subscribe-error";
        notifyMqttStateChange();
        return;
      }

      mqttState.subscribedTopics = [...sensorTopics];
      notifyMqttStateChange();
    });
  });

  mqttClient.on("reconnect", () => {
    mqttState.status = "reconnecting";
    notifyMqttStateChange();
  });

  mqttClient.on("offline", () => {
    mqttState.status = "offline";
    notifyMqttStateChange();
  });

  mqttClient.on("error", (error) => {
    mqttState.status = "error";
    mqttState.lastError = error.message;
    notifyMqttStateChange();
  });

  mqttClient.on("message", (topic, payload) => {
    const shouldStoreMessage = sensorTopics.some((filter) =>
      mqttTopicMatches(filter, topic),
    );

    if (shouldStoreMessage) {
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
    sensorTopics: [...sensorTopics],
    commandTopic,
  };
}

function getLatestSensorData() {
  return latestSensorData ? { ...latestSensorData } : null;
}

function getSensorSnapshot() {
  return Object.fromEntries(
    Object.entries(latestSensorDataBySensor).map(([sensorType, reading]) => [
      sensorType,
      { ...reading },
    ]),
  );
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
  getSensorSnapshot,
  onMqttStateChange,
  onSensorUpdate,
  publishMqttMessage,
};
