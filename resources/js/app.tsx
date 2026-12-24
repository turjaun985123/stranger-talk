import '../css/app.css';
import { createInertiaApp, router } from '@inertiajs/react';

import { registerApp } from './install';

registerApp();

void createInertiaApp({
    serverHead: true,
    progress: {
        color: '#2cc593',
    },
});

if (import.meta.env.DEV && typeof document !== 'undefined') {
    document.addEventListener('laravel:restarted', (event) => {
        event.preventDefault();
        router.reload();
    });
}
