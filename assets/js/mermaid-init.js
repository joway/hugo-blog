// Renders every <pre class="mermaid-diagram"> on the page. Loaded as an ES module by
// layouts/_markup/render-codeblock-mermaid.html.
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
import elkLayouts from 'https://cdn.jsdelivr.net/npm/@mermaid-js/layout-elk@0/dist/mermaid-layout-elk.esm.min.mjs';

mermaid.registerLayoutLoaders(elkLayouts);
mermaid.initialize({
  startOnLoad: false,
  // Sequential ids: the default timestamp ids can collide when a page has several diagrams.
  deterministicIds: true,
  layout: 'elk',
  theme: 'base',
  themeVariables: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif',
    fontSize: '15px',
    primaryColor: '#ffffff',
    primaryTextColor: '#1a1a1a',
    primaryBorderColor: '#444444',
    lineColor: '#555555',
    clusterBkg: '#f6f8fa',
    clusterBorder: '#d0d7de',
    edgeLabelBackground: '#ffffff',
  },
});
// The ELK plugin's CDN build loads a second copy of mermaid, which auto-renders every
// ".mermaid" element on the load event (Cloudflare Rocket Loader re-fires that event late)
// and collides with this run. So diagrams use their own class and are rendered only here.
mermaid.run({ querySelector: 'pre.mermaid-diagram' });
