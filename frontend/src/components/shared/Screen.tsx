import './shared.css';
import type { ReactNode } from 'react';

/** Wraps a route's screen with the `screen-<name>` test id the render gates look for. Applied by routes.tsx; screens must not add their own. */
export function Screen({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div data-testid={`screen-${name}`} className="screen-root">
      {children}
    </div>
  );
}

/** Placeholder a lane replaces. The route table adds the screen-<name> test id around every screen. */
export function StubScreen({ title }: { title: string }) {
  return (
    <div className="shared-page">
      <h1 className="shared-page__title">{title}</h1>
    </div>
  );
}
