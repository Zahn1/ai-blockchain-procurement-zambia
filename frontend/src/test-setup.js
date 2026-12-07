import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// findBy… and waitFor wait up to 5 s (default 1 s): with every test file running at once on a busy machine, a page
// can take longer than a second to render, which made random tests fail now and then.
configure({ asyncUtilTimeout: 5000 });
