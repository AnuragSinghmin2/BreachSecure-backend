import { PassThrough } from 'stream';

class PDFDocumentMock extends PassThrough {
  info: Record<string, any> = {};
  page: { width: number; height: number } = { width: 612, height: 792 };

  fontSize(_size: number): this {
    return this;
  }

  font(_name: string): this {
    return this;
  }

  fillColor(_color: string): this {
    return this;
  }

  text(_text: string, _x?: number | object, _y?: number | object, _options?: object): this {
    return this;
  }

  rect(_x: number, _y: number, _w: number, _h: number): this {
    return this;
  }

  fill(_color?: string): this {
    return this;
  }

  stroke(_color?: string): this {
    return this;
  }

  moveTo(_x: number, _y: number): this {
    return this;
  }

  lineTo(_x: number, _y: number): this {
    return this;
  }

  moveDown(_lines?: number): this {
    return this;
  }

  addPage(_options?: object): this {
    return this;
  }

  bufferedPageRange(): { start: number; count: number } {
    return { start: 0, count: 1 };
  }

  switchToPage(_pageIndex: number): this {
    return this;
  }

  end(): this {
    this.emit('data', Buffer.from('%PDF-1.4 Mock PDF Content'));
    this.emit('end');
    return this;
  }
}

export default PDFDocumentMock;
