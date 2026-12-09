import { useState } from 'react';
import type { SessionUser } from '../../services/api.service';
import { AuthScreen } from './AuthScreen';
import { Modal } from '../ui/Modal';
import { logout } from '../../services/api.service';

export function SessionRecovery({ originalUserId, onRecovered }: { originalUserId: string; onRecovered: (user: SessionUser) => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  return <>
    <div className="session-expired-banner" role="alert">
      <span>Tu sesión caducó. Tus cambios siguen en esta pestaña.</span>
      <button className="secondary-button" onClick={() => setOpen(true)}>Restablecer sesión</button>
    </div>
    {open && <Modal title="Restablecer sesión" abovePlayer onClose={() => setOpen(false)}>
      <div className="reauth-content">
        {error && <p role="alert">{error}</p>}
        <AuthScreen loginOnly status={{ setupRequired: false, user: null }} onAuthenticated={async user => {
          if (user.id !== originalUserId) { await logout(); setError('Inicia sesión con la cuenta original para recuperar estos cambios.'); return; }
          setError(''); setOpen(false); onRecovered(user);
        }} />
      </div>
    </Modal>}
  </>;
}
