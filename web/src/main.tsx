import { render } from 'preact';
import '@fontsource-variable/inter';
import '@fontsource-variable/archivo/wdth.css';
import './styl/tokeny.css';
import './styl/app.css';
import './styl/bb.css';
import './styl/szkielet.css';
import { App } from './App';
import { sledzWersje, sprawdzWersjePrzyStarcie } from './wersja';

render(<App />, document.getElementById('app')!);
void sprawdzWersjePrzyStarcie();
sledzWersje();
