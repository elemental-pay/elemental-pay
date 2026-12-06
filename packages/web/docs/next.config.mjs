import nextra from 'nextra';

export default nextra({ staticImage: false, contentDirBasePath: '/docs' })({
  output: 'export',
  images: { unoptimized: true },
  devIndicators: false,
});
