import { render } from "preact";
import { useEffect } from "preact/hooks";
import { Switch, Route } from "wouter-preact";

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
        <>
            <Header />
            <Modal />
            <Switch>
                <Route path="/" component={Home} />
                <Route path="/login" component={Login} />
                <Route path="/logout" component={Logout} />
                {/* <Route path="/users/:id" component={Home} /> */}
                <Route path={undefined} component={NotFound} />
            </Switch>
        </>
    );
}

render(<App />, document.getElementById("app")!);
