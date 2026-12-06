import { Layout, Navbar } from 'nextra-theme-docs';
import { Head } from 'nextra/components';
import { getPageMap } from 'nextra/page-map';
import 'nextra-theme-docs/style.css';
import './style.css';

export const metadata = { title: { default: 'Developer docs · Elemental Pay', template: '%s · Elemental Pay' }, icons: { icon: '/layers.svg' } };

export default async function RootLayout({ children }) {
  const logo = <span className="docs-brand"><img src="/layers.svg" width="30" height="30" alt="" />elemental <span>pay</span></span>;
  return <html lang="en" dir="ltr" suppressHydrationWarning>
    <Head color={{ hue: 149, saturation: 86, lightness: 48 }} />
    <body><Layout pageMap={await getPageMap('/docs')} navbar={<Navbar logo={logo} logoLink="/"><a href="/demo">Open demo ↗</a></Navbar>}
      nextThemes={{ defaultTheme: 'dark' }} editLink={null} feedback={{ content: null }}>
      {children}
    </Layout></body>
  </html>;
}
