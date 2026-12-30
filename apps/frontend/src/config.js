// TrackHive Global Frontend Configuration

const PROD_API_URL = 'https://trackhive-api.onrender.com';
const isProdHost =
  typeof window !== 'undefined' &&
  !window.location.hostname.includes('localhost') &&
  !window.location.hostname.includes('127.0.0.1');

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_NODE_URL ||
  (isProdHost ? PROD_API_URL : 'http://localhost:5000');

export const WS_BASE_URL = API_BASE_URL.replace(/^http/i, 'ws');

export const APP_ENV_LABEL = import.meta.env.PROD || isProdHost ? 'Production' : 'Development';

export const CITY_CENTER = {
  lat: 28.6315,
  lng: 77.2167,
  name: 'Delhi NCR',
  district: 'Delhi-NCR-01',
};

const CARTO_API_KEY = import.meta.env.VITE_CARTO_API_KEY?.trim();

export const MAP_SETTINGS = CARTO_API_KEY
  ? {
      defaultZoom: 13,
      minZoom: 10,
      maxZoom: 18,
      useDarkCssFilter: false,
      tileLayer: `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`,
      tileAttribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }
  : {
      defaultZoom: 13,
      minZoom: 10,
      maxZoom: 19,
      useDarkCssFilter: true,
      tileLayer: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      tileAttribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    };
