import type { ReactNode } from 'react';

interface PageHeaderProps {
  eyebrow: string;
  eyebrowIcon?: ReactNode;
  title: ReactNode;
  description: string;
  accent?: 'coral' | 'green' | 'blue';
  control?: ReactNode;
}

export function PageHeader({ eyebrow, eyebrowIcon, title, description, accent = 'coral', control }: PageHeaderProps) {
  return (
    <header className={`page-header page-header-${accent}`} aria-label={eyebrow}>
      <div>
        <h1>{eyebrowIcon ? <span className="page-title-icon" aria-hidden="true">{eyebrowIcon}</span> : null}{title}</h1>
        <p>{description}</p>
      </div>
      {control}
    </header>
  );
}
