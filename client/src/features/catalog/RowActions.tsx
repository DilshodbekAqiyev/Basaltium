import { ArrowDown, ArrowUp, MoreHorizontal, Pencil, Power, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useT } from '@/i18n/store';

type MoveProps = {
  name: string;
  canUp: boolean;
  canDown: boolean;
  onMove: (delta: -1 | 1) => void;
};

export function MoveButtons({ name, canUp, canDown, onMove }: MoveProps) {
  const t = useT();
  return (
    <div className="flex flex-col">
      <Button variant="ghost" size="icon-xs" aria-label={t('cat.row.up', { name })} disabled={!canUp} onClick={() => onMove(-1)}>
        <ArrowUp />
      </Button>
      <Button variant="ghost" size="icon-xs" aria-label={t('cat.row.down', { name })} disabled={!canDown} onClick={() => onMove(1)}>
        <ArrowDown />
      </Button>
    </div>
  );
}

type MenuProps = {
  name: string;
  active: boolean;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
};

export function RowMenu({ name, active, onEdit, onToggleActive, onDelete }: MenuProps) {
  const t = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('cat.row.actions', { name })}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil /> {t('act.edit')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onToggleActive}>
          <Power /> {active ? t('cat.row.deactivate') : t('cat.row.activate')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 /> {t('act.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
