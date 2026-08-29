import type { ReactNode } from 'react';

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description: string;
  accent?: 'coral' | 'green' | 'blue';
  control?: ReactNode;
}

export function PageHeader({ eyebrow, title, description, accent = 'coral', control }: PageHeaderProps) {
  return (
    <header className={`page-header page-header-${accent}`}>
      <div>
        <p className="eyebrow"><span className="eyebrow-dot" />{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {control}
    </header>
  );
}
