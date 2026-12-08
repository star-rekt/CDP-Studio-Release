/** A render error stays where it happened: the part that failed says so, with Try again, and the rest of the app keeps
 *  working -- never a blank window. Every page error (these, and any thrown outside React) is written to the app's error
 *  log (server: POST /api/log -> <data>/logs/app-errors.log) with where it happened, so its cause can be found. */
import { Component, type ReactNode } from 'react';

export function logError(where: string, error: unknown, extra?: string) {
  const e = error instanceof Error ? error : new Error(String(error));
  const session = new URLSearchParams(location.search).get('s') ?? '';
  void fetch('/api/log', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ where, session, message: e.message, stack: e.stack, extra }) }).catch(() => {});
}

let listening = false;
/** Errors thrown outside a render (an event handler, a promise): logged too. */
export function logPageErrors() {
  if (listening) return; listening = true;
  addEventListener('error', ev => logError('page', ev.error ?? ev.message));
  addEventListener('unhandledrejection', ev => logError('promise', ev.reason));
}

export class Guard extends Component<{ where: string; children: ReactNode; small?: boolean }, { error?: Error; tries: number }> {
  state: { error?: Error; tries: number } = { tries: 0 };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) { logError(this.props.where, error, info.componentStack ?? undefined); }
  render() {
    const { error, tries } = this.state;
    if (!error) return this.props.children;
    return <div role="alert" className={`st-guard${this.props.small ? ' is-small' : ''}`}>
      <b>{this.props.small ? 'This asset couldn’t be drawn.' : 'Something went wrong here.'}</b>
      <span>Your work is saved. The error is in the app’s error log.</span>
      <code>{error.message}</code>
      <button className="st-primary" onClick={() => this.setState({ error: undefined, tries: tries + 1 })}>Try again</button>
    </div>;
  }
}
