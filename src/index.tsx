import { render } from "preact";
import { useEffect } from "preact/hooks";
import { LocationProvider, Router, Route } from "preact-iso/router";

import { Header, Modal } from "@components";
import { Home, Login, Logout, NotFound } from "@pages";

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
                {/* <Route path="/users/:id" component={Home} /> */}
                <Route default component={NotFound} />
            </Router>
        </LocationProvider>
    );
}

render(<App />, document.getElementById("app")!);
