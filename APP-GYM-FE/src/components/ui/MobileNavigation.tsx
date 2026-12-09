import { useState } from 'react';
import { BarChart3, CalendarDays, Dumbbell, Leaf, MoreHorizontal } from 'lucide-react';
import type { Page } from '../../routes/app-routes';
import { Modal } from './Modal';

export function MobileNavigation({ page, admin = false, onNavigate }: { page: Page; admin?: boolean; onNavigate: (page: Page) => void }) {
  const [menu, setMenu] = useState<'progress' | 'more' | null>(null);
  const go = (target: Page) => { setMenu(null); onNavigate(target); };
  const items = [
    { id: 'plan', title: 'Plan', icon: CalendarDays, active: page === 'plan', action: () => go('plan') },
    { id: 'library', title: 'Rutinas', icon: Dumbbell, active: ['library', 'edit-plan'].includes(page), action: () => go('library') },
    { id: 'progress', title: 'Progreso', icon: BarChart3, active: ['progress', 'strength'].includes(page), action: () => setMenu('progress') },
    { id: 'nutrition', title: 'Nutrición', icon: Leaf, active: page === 'nutrition', action: () => go('nutrition') },
    { id: 'more', title: 'Más', icon: MoreHorizontal, active: ['profile', 'import', 'management', 'exercises'].includes(page), action: () => setMenu('more') },
  ];
  return <>
    <nav className="mobile-nav" aria-label="Navegación móvil">
      {items.map(item => <button key={item.id} className={item.active ? 'active' : ''} aria-current={item.active ? 'page' : undefined}
        aria-haspopup={['more', 'progress'].includes(item.id) ? 'dialog' : undefined} onClick={item.action}>
        <item.icon size={20} /><span>{item.title}</span>
      </button>)}
    </nav>
    {menu && <Modal title={menu === 'progress' ? 'Tu progreso' : 'Más opciones'} onClose={() => setMenu(null)}>
      <div className="mobile-menu-options">
        {menu === 'progress' ? <>
          <button className="secondary-button" onClick={() => go('progress')}>Historial de entrenamientos</button>
          <button className="secondary-button" onClick={() => go('strength')}>Progreso de pesos</button>
        </> : <>
          <button className="secondary-button" onClick={() => go('profile')}>Mi perfil</button>
          <button className="secondary-button" onClick={() => go('import')}>Crear o importar rutina</button>
          {admin && <>
            <button className="secondary-button" onClick={() => go('exercises')}>Ejercicios</button>
            <button className="secondary-button" onClick={() => go('management')}>Usuarios</button>
          </>}
        </>}
      </div>
    </Modal>}
  </>;
}
