import { useState } from 'react';
import { promptInstall, useInstallState } from '../lib/pwa';
import '../install.css';

type Props = {
  className?: string;
  label?: string;
};

/**
 * Bouton « Installer l'app » : fenêtre d'installation du navigateur quand elle est disponible,
 * sinon (iOS) une petite infobulle qui explique Partager → Sur l'écran d'accueil.
 * Ne rend rien si l'app est déjà installée ou si l'installation n'est pas possible.
 */
export default function InstallButton({ className, label = "Installer l'app" }: Props) {
  const { canInstall, standalone, ios } = useInstallState();
  const [tipOpen, setTipOpen] = useState(false);

  if (standalone) return null;
  if (!canInstall && !ios) return null;

  const classes = className ? `install-btn ${className}` : 'install-btn';

  if (canInstall) {
    return (
      <button type="button" className={classes} aria-label={label} onClick={() => void promptInstall()}>
        {label}
      </button>
    );
  }

  return (
    <div className="install-wrap">
      <button
        type="button"
        className={classes}
        aria-label={label}
        aria-expanded={tipOpen}
        aria-controls={tipOpen ? 'install-tip' : undefined}
        onClick={() => setTipOpen((open) => !open)}
      >
        {label}
      </button>
      {tipOpen && (
        <div className="install-tip" id="install-tip" role="note">
          <p>
            Pour installer Lock In : touche <strong>Partager</strong> puis <strong>« Sur l’écran d’accueil »</strong>.
          </p>
          <button type="button" className="install-tip-close" onClick={() => setTipOpen(false)}>
            Compris
          </button>
        </div>
      )}
    </div>
  );
}
