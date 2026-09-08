import { render } from "preact";
import { useEffect } from "preact/hooks";
import { LocationProvider, Router, Route } from "preact-iso/router";

import { Header, Modal } from "@components";
import { Admin, Home, Login, Logout, NotFound } from "@pages";

import "./styles/reset.css";
import "./styles/index.css";

export function App() {
    useEffect(() => {
        let cleanup: (() => void) | void;
        let cancelled = false;

        (async () => {
            const { bootstrap } = await import("./bootstrap");

            if (cancelled) return;

            cleanup = await bootstrap();
        })();

        return () => {
            cancelled = true;
            cleanup?.();
        };
    }, []);

    return (
        <LocationProvider>
            <Header />
            <Modal />
            <Router>
                <Route path="/" component={Home} />
                <Route path="/login" component={Login} />
                <Route path="/logout" component={Logout} />
                <Route path="/users/:id" component={Home} />
                {/* Both open a modal over the canvas, so they render Home and
                    let it decide which one from the matched route - by the
                    path prefix, since both use :id here rather than a
                    route-specific param name. */}
                <Route path="/tags/:id" component={Home} />
                {/* Code-split: the panel's chunk is only fetched when an
                    admin actually navigates here (see @pages/Admin). */}
                <Route path="/admin" component={Admin} />
                <Route default component={NotFound} />
            </Router>
        </LocationProvider>
    );
}

render(<App />, document.getElementById("app")!);
