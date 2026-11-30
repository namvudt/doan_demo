import { Component, Suspense, type ReactNode } from "react";
import { BrowserRouter } from "react-router-dom";
import { PreviewProvider } from "../preview/PreviewProvider";
import { AppProvider } from "./AppContext";
import { AppRouter } from "./AppRouter";
import { RouteErrorPage } from "./RouteErrors";
import { Loading } from "../components/Loading";

class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <RouteErrorPage /> : this.props.children;
  }
}

export function App() {
  return (
    <BrowserRouter>
      <PreviewProvider>
        <AppProvider>
          <ErrorBoundary>
            <Suspense fallback={<Loading />}>
              <AppRouter />
            </Suspense>
          </ErrorBoundary>
        </AppProvider>
      </PreviewProvider>
    </BrowserRouter>
  );
}
