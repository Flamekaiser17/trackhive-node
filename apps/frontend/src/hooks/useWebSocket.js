import { useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';

function getJwtRole(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role || null;
  } catch {
    return null;
  }
}

/**
 * Real-time Socket Hook
 * Connects directly to the TrackHive Node.js Socket.io gateway using the authenticated JWT.
 * Bridges live telemetry events into the format expected by FleetContext.
 */
const useWebSocket = () => {
  const [connected, setConnected] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(true);
  const [lastMessage, setLastMessage] = useState(null);

  const socketRef = useRef(null);

  useEffect(() => {
    const isProdHost = typeof window !== 'undefined' && !window.location.hostname.includes('localhost') && !window.location.hostname.includes('127.0.0.1');
    const backendUrl =
      import.meta.env.VITE_NODE_URL ||
      import.meta.env.VITE_API_URL ||
      (isProdHost ? 'https://trackhive-api.onrender.com' : 'http://localhost:5000');

    const connectSocket = () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }

      const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
      if (!token) {
        setConnected(false);
        return;
      }

      const socket = io(backendUrl, {
        transports: ['websocket', 'polling'],
        auth: { token },
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
      });

      socketRef.current = socket;

      socket.on('connect', () => {
        setConnected(true);
        setDataLoaded(true);
        if (getJwtRole(token) === 'ADMIN') {
          socket.emit('join:room', 'room:admin');
          console.log('[Socket] Connected to TrackHive real-time gateway, joined room:admin');
        }
      });

      socket.on('disconnect', () => {
        setConnected(false);
      });

      socket.on('fleet:agent_moved', (data) => {
        setLastMessage({
          type: 'agent_location_update',
          agent_id: data.agentId,
          agent_name: `Agent_${data.agentId}`,
          lat: data.lat,
          lng: data.lng,
          speed: data.speed,
          battery: data.battery,
          status: 'available',
        });
      });

      socket.on('fleet:status_updated', (data) => {
        setLastMessage({
          type: 'agent_status_change',
          agent_id: data.agentId,
          status: data.status,
        });
      });

      socket.on('order:assigned', (data) => {
        setLastMessage({
          type: 'order_update',
          order_id: data.orderId,
          agent_id: data.agentId,
          status: data.status,
        });
      });
    };

    const disconnectSocket = () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnected(false);
    };

    connectSocket();
    window.addEventListener('auth_login', connectSocket);
    window.addEventListener('auth_logout', disconnectSocket);

    return () => {
      window.removeEventListener('auth_login', connectSocket);
      window.removeEventListener('auth_logout', disconnectSocket);
      disconnectSocket();
    };
  }, []);

  const sendMessage = useCallback((data) => {
    if (socketRef.current?.connected) {
      if (data?.type === 'TELEMETRY_PING') {
        socketRef.current.emit('agent:telemetry', data);
      } else {
        socketRef.current.emit('message', data);
      }
    }
  }, []);

  return { connected, dataLoaded, lastMessage, sendMessage };
};

export default useWebSocket;
