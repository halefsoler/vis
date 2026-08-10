import { useCallback, useEffect, useState } from "react";

import { listDevices, type DeviceOption } from "./devices";

export interface DeviceLists {
  mics: DeviceOption[];
  cameras: DeviceOption[];
  refresh: () => void;
}

/**
 * Lista de câmeras e microfones, sempre atual. Aparelhos entram e saem durante
 * a sessão — iPhone por Continuity, fone Bluetooth — e a troca precisa estar
 * disponível também no meio de uma gravação.
 */
export function useDevices(): DeviceLists {
  const [mics, setMics] = useState<DeviceOption[]>([]);
  const [cameras, setCameras] = useState<DeviceOption[]>([]);

  const refresh = useCallback(() => {
    void listDevices().then(({ mics: m, cameras: c }) => {
      setMics(m);
      setCameras(c);
    });
  }, []);

  useEffect(() => {
    refresh();
    navigator.mediaDevices.addEventListener("devicechange", refresh);
    return () => navigator.mediaDevices.removeEventListener("devicechange", refresh);
  }, [refresh]);

  return { mics, cameras, refresh };
}
