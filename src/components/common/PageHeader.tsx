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
    <header className={`page-header page-header-${accent}`}>
      <div>
        <p className="eyebrow">{eyebrowIcon ?? <span className="eyebrow-dot" />}{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {control}
    </header>
  );
}
