import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./routine-wizard.css";
import "./responsive.css";
import './phone-workout.css';
import { RenderBoundary } from './components/ui/RenderBoundary';
import { MobileNavigation } from './components/ui/MobileNavigation';
import { readRoute, routePath } from './routes/app-routes';

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RenderBoundary navigation={<div className="recovery-navigation"><MobileNavigation page={readRoute().page} onNavigate={page => { window.location.href = routePath({ page }); }} /></div>}><App /></RenderBoundary>
  </React.StrictMode>,
);
