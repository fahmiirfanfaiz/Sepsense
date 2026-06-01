"use client";

import { useEffect, useState } from "react";
import { io } from "socket.io-client";

const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";
const socketBaseUrl = process.env.NEXT_PUBLIC_SOCKET_IO_URL || apiBaseUrl;

const sensorBlueprints = [
  {
    key: "mpu6050",
    label: "MPU6050",
    accent: "from-cyan-400 via-sky-400 to-blue-500",
    description:
      "Accelerometer dan gyroscope untuk gerakan, orientasi, dan getaran.",
    seriesKey: "accelX",
    fields: [
      { label: "Accel X", keys: ["accelX", "ax", "accelerometerX"] },
      { label: "Accel Y", keys: ["accelY", "ay", "accelerometerY"] },
      { label: "Accel Z", keys: ["accelZ", "az", "accelerometerZ"] },
      { label: "Gyro X", keys: ["gyroX", "gx"] },
      { label: "Gyro Y", keys: ["gyroY", "gy"] },
      { label: "Gyro Z", keys: ["gyroZ", "gz"] },
      { label: "Temp", keys: ["temperature", "temp", "tempC"] },
    ],
    highlightKeys: ["accelX", "accelY", "accelZ", "gyroX", "gyroY", "gyroZ"],
  },
  {
    key: "mlx90614",
    label: "MLX90614",
    accent: "from-emerald-300 via-teal-400 to-cyan-500",
    description:
      "Sensor suhu non-contact untuk body temperature dan ambient temperature.",
    seriesKey: "objectTemp",
    fields: [
      {
        label: "Object Temp",
        keys: ["objectTemp", "objectTemperature", "bodyTemp"],
      },
      { label: "Ambient Temp", keys: ["ambientTemp", "ambientTemperature"] },
      { label: "Temp", keys: ["temperature", "temp", "tempC"] },
    ],
    highlightKeys: ["objectTemp", "ambientTemp", "temperature"],
  },
  {
    key: "max30102",
    label: "MAX30102",
    accent: "from-rose-400 via-pink-400 to-fuchsia-500",
    description: "Heart rate dan SpO2 untuk pemantauan vital sign.",
    seriesKey: "heartRate",
    fields: [
      { label: "Heart Rate", keys: ["heartRate", "bpm", "pulse"] },
      { label: "SpO2", keys: ["spo2", "oxygenSaturation", "spo2Percent"] },
      { label: "IR", keys: ["ir", "infrared"] },
      { label: "Red", keys: ["red"] },
    ],
    highlightKeys: ["heartRate", "spo2"],
  },
];

function formatTimestamp(value) {
  if (!value) {
    return "Belum ada data";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

function readMetric(source, keys) {
  if (!source) {
    return null;
  }

  for (const key of keys) {
    const value = toNumber(source[key]);

    if (value !== null) {
      return value;
    }
  }

  return null;
}

function formatMetricValue(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "--";
  }

  if (Math.abs(value) >= 100 || Number.isInteger(value)) {
    return value.toFixed(0);
  }

  return value.toFixed(digits);
}

function normalizeHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  return history.filter(Boolean).map((entry) => ({
    ...entry,
    receivedAt: entry.receivedAt || entry.timestamp || null,
  }));
}

function buildSeries(history, sensorKey, keys) {
  const orderedEntries = [...history].reverse();

  return orderedEntries
    .filter((entry) => entry.sensorType === sensorKey)
    .map((entry) => readMetric(entry, keys))
    .filter((value) => value !== null);
}

function Sparkline({ values, stroke = "#7dd3fc" }) {
  if (!values.length) {
    return (
      <div className="flex h-28 items-center justify-center rounded-3xl border border-white/10 bg-white/5 text-sm text-slate-400">
        Menunggu data sensor
      </div>
    );
  }

  const width = 320;
  const height = 120;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const stepX = values.length > 1 ? width / (values.length - 1) : width;

  const points = values
    .map((value, index) => {
      const x = index * stepX;
      const y = height - ((value - min) / span) * (height - 16) - 8;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-28 w-full overflow-visible"
    >
      <defs>
        <linearGradient
          id={`gradient-${stroke.replace(/[^a-z0-9]/gi, "")}`}
          x1="0"
          x2="0"
          y1="0"
          y2="1"
        >
          <stop offset="0%" stopColor={stroke} stopOpacity="0.8" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.05" />
        </linearGradient>
      </defs>
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
      <polyline
        fill={`url(#gradient-${stroke.replace(/[^a-z0-9]/gi, "")})`}
        stroke="none"
        points={`0,${height} ${points} ${width},${height}`}
      />
    </svg>
  );
}

function MetricCard({ label, value, unit, hint }) {
  return (
    <div className="rounded-3xl border border-white/10 bg-white/6 p-4 shadow-[0_12px_40px_rgba(4,13,26,0.35)] backdrop-blur">
      <div className="text-xs uppercase tracking-[0.24em] text-slate-400">
        {label}
      </div>
      <div className="mt-3 flex items-end gap-2">
        <div className="text-3xl font-semibold text-white">{value}</div>
        {unit ? (
          <div className="pb-1 text-sm text-slate-400">{unit}</div>
        ) : null}
      </div>
      {hint ? <div className="mt-3 text-sm text-slate-400">{hint}</div> : null}
    </div>
  );
}

function SensorPanel({ sensor, reading, history, isActive }) {
  const values = buildSeries(history, sensor.key, [sensor.seriesKey]);

  const latestValues = sensor.fields.map((field) => {
    const value = readMetric(reading, field.keys);
    return {
      ...field,
      value,
    };
  });

  return (
    <section className="rounded-[28px] border border-white/10 bg-slate-950/60 p-5 shadow-[0_20px_70px_rgba(3,7,18,0.45)] backdrop-blur-xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-linear-to-br ${sensor.accent} text-base font-bold text-slate-950`}
            >
              {sensor.label.slice(0, 2)}
            </span>
            <div>
              <h2 className="text-lg font-semibold text-white">
                {sensor.label}
              </h2>
              <p className="text-sm text-slate-400">{sensor.description}</p>
            </div>
          </div>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-[0.22em] ${
            isActive
              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
              : "border-white/10 bg-white/5 text-slate-400"
          }`}
        >
          {isActive ? "Aktif" : "Menunggu"}
        </span>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {latestValues.map((field) => (
          <div
            key={field.label}
            className="rounded-2xl border border-white/10 bg-white/5 p-4"
          >
            <div className="text-xs uppercase tracking-[0.2em] text-slate-400">
              {field.label}
            </div>
            <div className="mt-2 text-2xl font-semibold text-white">
              {formatMetricValue(field.value)}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-3xl border border-white/10 bg-linear-to-br from-white/8 to-white/4 p-4">
        <Sparkline
          values={values}
          stroke={
            sensor.key === "mpu6050"
              ? "#38bdf8"
              : sensor.key === "mlx90614"
                ? "#34d399"
                : "#fb7185"
          }
        />
      </div>
    </section>
  );
}

function HistoryItem({ entry }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-medium text-white">
          {entry.sensorLabel || entry.sensorType || "Sensor"}
        </div>
        <div className="text-xs text-slate-400">
          {formatTimestamp(entry.receivedAt)}
        </div>
      </div>
      <div className="mt-2 text-sm text-slate-300">{entry.topic}</div>
      <pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-950/80 p-3 text-xs leading-5 text-slate-300">
        {JSON.stringify(entry, null, 2)}
      </pre>
    </div>
  );
}

export default function Home() {
  const [mqttStatus, setMqttStatus] = useState(null);
  const [latestPayload, setLatestPayload] = useState(null);
  const [sensorSnapshot, setSensorSnapshot] = useState({});
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function fetchDashboardData() {
      try {
        const [statusResponse, latestResponse, historyResponse] =
          await Promise.all([
            fetch(`${apiBaseUrl}/api/mqtt/status`, { cache: "no-store" }),
            fetch(`${apiBaseUrl}/api/sensor/latest`, { cache: "no-store" }),
            fetch(`${apiBaseUrl}/api/sensor/history?limit=12`, {
              cache: "no-store",
            }),
          ]);

        const statusJson = await statusResponse.json();
        const latestJson = await latestResponse.json().catch(() => null);
        const historyJson = await historyResponse.json();

        if (!active) {
          return;
        }

        setMqttStatus(statusJson);
        setLatestPayload(latestJson?.data || null);
        setSensorSnapshot(latestJson?.sensors || {});
        setHistory(normalizeHistory(historyJson?.data || []));
        setError(null);
      } catch (fetchError) {
        if (!active) {
          return;
        }

        setError(fetchError.message);
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    fetchDashboardData();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const socket = io(socketBaseUrl, {
      transports: ["websocket"],
      reconnection: true,
    });

    socket.on("dashboard:snapshot", (snapshot) => {
      setMqttStatus(
        snapshot?.state
          ? { state: snapshot.state, config: snapshot.config || {} }
          : null,
      );
      setLatestPayload(snapshot?.latest || null);
      setSensorSnapshot(snapshot?.sensors || {});
      setHistory(normalizeHistory(snapshot?.history || []));
      setError(null);
      setIsLoading(false);
    });

    socket.on("sensor:reading", ({ reading, snapshot }) => {
      if (!reading) {
        return;
      }

      setLatestPayload(reading);
      setSensorSnapshot((currentSnapshot) => ({
        ...currentSnapshot,
        [reading.sensorType]: reading,
      }));
      setHistory((currentHistory) => {
        const nextHistory = normalizeHistory([reading, ...currentHistory]);
        return nextHistory.slice(0, 12);
      });
      setError(null);

      if (snapshot?.state) {
        setMqttStatus({ state: snapshot.state, config: snapshot.config || {} });
      }
    });

    socket.on("mqtt:status", ({ state, config }) => {
      if (!state) {
        return;
      }

      setMqttStatus({ state, config: config || {} });
      setError(null);
    });

    socket.on("connect_error", (socketError) => {
      setError(socketError.message);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const mqttState = mqttStatus?.state || {};
  const mqttConfig = mqttStatus?.config || {};
  const latestReading = latestPayload || {};

  const mpuReading =
    sensorSnapshot.mpu6050 ||
    (latestReading.sensorType === "mpu6050" ? latestReading : null);
  const mlxReading =
    sensorSnapshot.mlx90614 ||
    (latestReading.sensorType === "mlx90614" ? latestReading : null);
  const maxReading =
    sensorSnapshot.max30102 ||
    (latestReading.sensorType === "max30102" ? latestReading : null);

  const mpuValues = [
    readMetric(mpuReading, ["accelX", "ax", "accelerometerX"]),
    readMetric(mpuReading, ["accelY", "ay", "accelerometerY"]),
    readMetric(mpuReading, ["accelZ", "az", "accelerometerZ"]),
  ].filter((value) => value !== null);

  const temperature =
    readMetric(mlxReading, ["objectTemp", "objectTemperature", "bodyTemp"]) ||
    readMetric(mlxReading, ["temperature", "temp", "tempC"]) ||
    readMetric(latestReading, ["temperature", "temp", "tempC"]);

  const heartRate = readMetric(maxReading, ["heartRate", "bpm", "pulse"]);
  const spo2 = readMetric(maxReading, [
    "spo2",
    "oxygenSaturation",
    "spo2Percent",
  ]);

  const recentEntries = history.slice(0, 8);

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.18),transparent_28%),radial-gradient(circle_at_top_right,rgba(52,211,153,0.14),transparent_22%),radial-gradient(circle_at_bottom_right,rgba(244,114,182,0.12),transparent_24%)]" />

      <section className="relative mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <header className="rounded-4xl border border-white/10 bg-white/6 p-6 shadow-[0_24px_80px_rgba(3,7,18,0.38)] backdrop-blur-xl lg:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <div className="inline-flex items-center rounded-full border border-cyan-400/20 bg-cyan-400/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em] text-cyan-200">
                Sepsense ESP32 Dashboard
              </div>
              <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                Visualisasi data live untuk MPU6050, MLX90614, dan MAX30102
                dalam satu layar.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
                Dashboard ini membaca status MQTT broker, snapshot sensor
                terkini, history pembacaan, dan log payload mentah agar
                integrasi ESP32 bisa diuji cepat tanpa perlu buka tool lain.
              </p>
            </div>

            <div className="grid min-w-65 gap-3 rounded-3xl border border-white/10 bg-slate-950/55 p-4 text-sm text-slate-300 shadow-[0_16px_50px_rgba(3,7,18,0.35)]">
              <div className="flex items-center justify-between gap-4">
                <span>Status Broker</span>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] ${mqttState?.status === "connected" ? "bg-emerald-400/15 text-emerald-200" : "bg-amber-400/15 text-amber-200"}`}
                >
                  {mqttState?.status || "unknown"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Broker URL</span>
                <span className="font-mono text-xs text-slate-200">
                  {mqttConfig.brokerUrl || apiBaseUrl}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Topics</span>
                <span className="text-right text-xs text-slate-200">
                  {Array.isArray(mqttConfig.sensorTopics)
                    ? mqttConfig.sensorTopics.join(", ")
                    : mqttConfig.sensorTopic || "-"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Last Message</span>
                <span className="text-xs text-slate-200">
                  {formatTimestamp(mqttState?.lastMessageAt)}
                </span>
              </div>
            </div>
          </div>

          {error ? (
            <div className="mt-5 rounded-2xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
              {error}
            </div>
          ) : null}

          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="MQTT Status"
              value={mqttState?.status || "unknown"}
              hint={
                mqttState?.lastError ||
                "Broker connection state from backend service."
              }
            />
            <MetricCard
              label="Latest Sensor"
              value={
                latestReading.sensorLabel || latestReading.sensorType || "-"
              }
              hint={formatTimestamp(latestReading.receivedAt)}
            />
            <MetricCard
              label="MPU6050 Vector"
              value={
                mpuValues.length
                  ? `${formatMetricValue(
                      mpuValues.reduce(
                        (sum, value) => sum + Math.abs(value),
                        0,
                      ),
                      1,
                    )}`
                  : "--"
              }
              unit="g"
              hint="Arah dan intensitas gerakan dari accelerometer."
            />
            <MetricCard
              label="Vital Summary"
              value={
                heartRate !== null
                  ? `${formatMetricValue(heartRate, 0)} BPM`
                  : "--"
              }
              hint={
                spo2 !== null
                  ? `SpO2 ${formatMetricValue(spo2, 0)}%`
                  : "Data MAX30102 belum diterima."
              }
            />
          </div>
        </header>

        <div className="grid gap-6 xl:grid-cols-3">
          {sensorBlueprints.map((sensor) => {
            const reading =
              sensorSnapshot[sensor.key] ||
              (latestReading.sensorType === sensor.key ? latestReading : null);

            return (
              <SensorPanel
                key={sensor.key}
                sensor={sensor}
                reading={reading}
                history={history}
                isActive={Boolean(reading)}
              />
            );
          })}
        </div>

        <section className="grid gap-6 xl:grid-cols-[1.3fr_0.9fr]">
          <div className="rounded-[28px] border border-white/10 bg-slate-950/60 p-5 shadow-[0_20px_70px_rgba(3,7,18,0.45)] backdrop-blur-xl">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl font-semibold text-white">
                  Sensor Timeline
                </h2>
                <p className="text-sm text-slate-400">
                  Urutan pembacaan terbaru dari backend MQTT.
                </p>
              </div>
              <div className="text-sm text-slate-400">
                {isLoading
                  ? "Memuat data..."
                  : `${history.length} pembacaan tersimpan`}
              </div>
            </div>

            <div className="mt-5 grid gap-4">
              {recentEntries.length ? (
                recentEntries.map((entry, index) => (
                  <HistoryItem
                    key={`${entry.topic}-${entry.receivedAt || index}`}
                    entry={entry}
                  />
                ))
              ) : (
                <div className="rounded-3xl border border-dashed border-white/10 bg-white/5 p-8 text-sm leading-7 text-slate-300">
                  Belum ada payload masuk. Pastikan ESP32 mengirim JSON ke topic
                  yang sesuai, misalnya{" "}
                  <span className="font-mono text-cyan-200">
                    sepsense/mpu6050/data
                  </span>
                  ,{" "}
                  <span className="font-mono text-cyan-200">
                    sepsense/mlx90614/data
                  </span>
                  , atau{" "}
                  <span className="font-mono text-cyan-200">
                    sepsense/max30102/data
                  </span>
                  .
                </div>
              )}
            </div>
          </div>

          <aside className="rounded-[28px] border border-white/10 bg-slate-950/60 p-5 shadow-[0_20px_70px_rgba(3,7,18,0.45)] backdrop-blur-xl">
            <h2 className="text-xl font-semibold text-white">Payload Guide</h2>
            <p className="mt-2 text-sm text-slate-400">
              Format ini membantu ESP32 mengirim data yang konsisten agar
              dashboard bisa membaca field secara otomatis.
            </p>

            <div className="mt-5 space-y-4">
              <div className="rounded-3xl border border-white/10 bg-white/5 p-4">
                <div className="text-sm font-medium text-cyan-200">MPU6050</div>
                <pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-950/80 p-3 text-xs leading-5 text-slate-300">
                  {`{
  "sensorType": "mpu6050",
  "accelX": 0.12,
  "accelY": -0.08,
  "accelZ": 0.99,
  "gyroX": 1.2,
  "gyroY": 0.4,
  "gyroZ": -0.6
}`}
                </pre>
              </div>

              <div className="rounded-3xl border border-white/10 bg-white/5 p-4">
                <div className="text-sm font-medium text-emerald-200">
                  MLX90614
                </div>
                <pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-950/80 p-3 text-xs leading-5 text-slate-300">
                  {`{
  "sensorType": "mlx90614",
  "objectTemp": 36.4,
  "ambientTemp": 29.7
}`}
                </pre>
              </div>

              <div className="rounded-3xl border border-white/10 bg-white/5 p-4">
                <div className="text-sm font-medium text-rose-200">
                  MAX30102
                </div>
                <pre className="mt-3 overflow-x-auto rounded-2xl bg-slate-950/80 p-3 text-xs leading-5 text-slate-300">
                  {`{
  "sensorType": "max30102",
  "heartRate": 78,
  "spo2": 98,
  "ir": 52340,
  "red": 41200
}`}
                </pre>
              </div>
            </div>
          </aside>
        </section>
      </section>
    </main>
  );
}
