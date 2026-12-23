import { Component, ErrorInfo, ReactNode } from "react";
import { ErrorBoundaryFallback } from "../pages/ErrorPage";
import { monitoringService } from "../services/monitoringService";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    monitoringService.captureException(error, "ErrorBoundary");
    console.error("HostelOS Runtime Exception:", error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError && this.state.error) {
      return (
        <ErrorBoundaryFallback
          error={this.state.error}
          resetErrorBoundary={this.handleReset}
        />
      );
    }

    return this.childrenOrFallback();
  }

  private childrenOrFallback() {
    return this.props.children;
  }
}
