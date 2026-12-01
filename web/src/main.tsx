import { render } from 'preact';
import '@fontsource-variable/inter';
import '@fontsource-variable/inter-tight';
import './styl/tokeny.css';
import './styl/app.css';
import { App } from './App';

render(<App />, document.getElementById('app')!);
