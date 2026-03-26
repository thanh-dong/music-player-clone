import { useEffect, useState } from "react";

const WEATHER_CACHE_KEY = "weather-cache";
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface WeatherData {
  tempC: string;
  icon: string;
}

interface CachedWeather {
  data: WeatherData;
  timestamp: number;
}

const WEATHER_CODE_ICONS: Record<string, string> = {
  "113": "☀️",
  "116": "⛅",
  "119": "☁️",
  "122": "☁️",
  "143": "🌫️",
  "176": "🌦️",
  "179": "🌨️",
  "182": "🌨️",
  "185": "🌨️",
  "200": "⛈️",
  "227": "🌨️",
  "230": "🌨️",
  "248": "🌫️",
  "260": "🌫️",
  "263": "🌧️",
  "266": "🌧️",
  "281": "🌧️",
  "284": "🌧️",
  "293": "🌧️",
  "296": "🌧️",
  "299": "🌧️",
  "302": "🌧️",
  "305": "🌧️",
  "308": "🌧️",
  "311": "🌧️",
  "314": "🌧️",
  "317": "🌧️",
  "320": "🌨️",
  "323": "🌨️",
  "326": "🌨️",
  "329": "🌨️",
  "332": "🌨️",
  "335": "🌨️",
  "338": "🌨️",
  "350": "🌧️",
  "353": "🌧️",
  "356": "🌧️",
  "359": "🌧️",
  "362": "🌧️",
  "365": "🌧️",
  "368": "🌨️",
  "371": "🌨️",
  "374": "🌧️",
  "377": "🌧️",
  "386": "⛈️",
  "389": "⛈️",
  "392": "⛈️",
  "395": "⛈️",
};

function getCachedWeather(): WeatherData | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const cached: CachedWeather = JSON.parse(raw);
    if (Date.now() - cached.timestamp > WEATHER_CACHE_TTL_MS) {
      localStorage.removeItem(WEATHER_CACHE_KEY);
      return null;
    }
    return cached.data;
  } catch {
    return null;
  }
}

function setCachedWeather(data: WeatherData): void {
  const cached: CachedWeather = { data, timestamp: Date.now() };
  localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(cached));
}

function parseWeatherResponse(json: unknown): WeatherData | null {
  const obj = json as Record<string, unknown>;
  const conditions = obj?.current_condition as Record<string, unknown>[] | undefined;
  const current = conditions?.[0];
  if (!current) return null;
  const code = current.weatherCode as string;
  return {
    tempC: current.temp_C as string,
    icon: WEATHER_CODE_ICONS[code] ?? "🌤️",
  };
}

/** Returns current weather for Ho Chi Minh City, cached in localStorage for 30 min. */
export function useWeather(): WeatherData | null {
  const [weather, setWeather] = useState<WeatherData | null>(() => getCachedWeather());

  useEffect(() => {
    const cached = getCachedWeather();
    if (cached) {
      setWeather(cached);
      return;
    }

    const controller = new AbortController();

    fetch("https://wttr.in/Ho+Chi+Minh+City?format=j1", {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("Weather fetch failed");
        return res.json();
      })
      .then((json: unknown) => {
        const data = parseWeatherResponse(json);
        if (!data) return;
        setCachedWeather(data);
        setWeather(data);
      })
      .catch(() => {
        // Silently fail — badge stays hidden
      });

    return () => controller.abort();
  }, []);

  // Refresh every 30 minutes
  useEffect(() => {
    const interval = setInterval(() => {
      fetch("https://wttr.in/Ho+Chi+Minh+City?format=j1")
        .then((res) => {
          if (!res.ok) throw new Error("Weather fetch failed");
          return res.json();
        })
        .then((json: unknown) => {
          const data = parseWeatherResponse(json);
          if (!data) return;
          setCachedWeather(data);
          setWeather(data);
        })
        .catch(() => {});
    }, WEATHER_CACHE_TTL_MS);

    return () => clearInterval(interval);
  }, []);

  return weather;
}
