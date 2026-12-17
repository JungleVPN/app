import { Button, Surface } from '@heroui/react';
import { Paragraph } from '../../../../../../ui';
import { BlockButtons } from '../../BlockButton/BlockButtons';
import type { IBlockRendererProps } from '../rendererBlock.interface';
import classes from './timelineBlock.module.css';

export const TimelineBlockRenderer = ({ blocks }: IBlockRendererProps) => {
  return (
    <Surface className={`z-[3] ${classes.timelineRoot}`} variant='transparent'>
      <div className='flex flex-col'>
        {blocks.map((block, index) => {
          const isLast = index === blocks.length - 1;

          return (
            <div key={index} className={`relative flex gap-3 ${classes.timelineItem}`}>
              <div className='flex flex-col items-center'>
                <div className={classes.timelineItemBullet}>
                  <Button isIconOnly className='size-9 shrink-0 rounded-full' variant='primary'>
                    <span className={classes.bulletNumber}>{index + 1}</span>
                  </Button>
                </div>
                {!isLast ? (
                  <div
                    aria-hidden
                    className='mt-1 min-h-[12px] w-px flex-1'
                    style={{ background: 'var(--tl-line-color, rgba(255, 255, 255, 0.08))' }}
                  />
                ) : null}
              </div>
              <div className='min-w-0 flex-1 pb-4'>
                <Paragraph className={'font-bold text-sm mb-2'}>{block.title}</Paragraph>
                <Paragraph className={'text-muted'}>{block.description}</Paragraph>
                <div className='mt-2'>
                  <BlockButtons buttons={block.buttons} variant='light' />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Surface>
  );
};
