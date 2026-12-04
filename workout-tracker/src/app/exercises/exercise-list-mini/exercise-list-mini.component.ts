import { Component, ChangeDetectionStrategy, ElementRef, afterNextRender, computed, inject, linkedSignal, output, signal, viewChild } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, map } from 'rxjs/operators';
import { ExerciseService } from '../_services/exercise.service';
import { TargetAreaService } from '../_services/target-area.service';
import { ExerciseDTO } from '../../api';

@Component({
  selector: 'wt-exercise-list-mini',
  templateUrl: './exercise-list-mini.component.html',
  styleUrls: ['./exercise-list-mini.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExerciseListMiniComponent {
  private readonly _exerciseSvc = inject(ExerciseService);
  private readonly _targetAreaSvc = inject(TargetAreaService);

  public static readonly PAGE_SIZE = 10;

  readonly exerciseSelected = output<ExerciseDTO>();

  protected readonly nameFilter = signal<string>('');
  protected readonly selectedTargetAreas = signal<string[]>([]);

  //Signals don't have debounce natively, so we go through an observable
  private readonly _debouncedName = toSignal(
    toObservable(this.nameFilter).pipe(debounceTime(300)),
    { initialValue: '' }
  );

  //Zero-based. Snaps back to the first page whenever either filter changes.
  protected readonly pageIndex = linkedSignal<{ name: string, areas: string[] }, number>({
    source: () => ({ name: this._debouncedName(), areas: this.selectedTargetAreas() }),
    computation: () => 0
  });

  public readonly targetAreas = toSignal(
    this._targetAreaSvc.getAll().pipe(map(areas => areas.map(targetArea => targetArea.name))),
    { initialValue: [] as string[] }
  );

  //The one and only place exercises get fetched. Re-runs when the name, target areas or page change.
  private readonly _page = rxResource({
    params: () => ({
      first: this.pageIndex() * ExerciseListMiniComponent.PAGE_SIZE,
      name: this._debouncedName(),
      areas: this.selectedTargetAreas()
    }),
    stream: ({ params }) => this._exerciseSvc.getAll(
      params.first,
      ExerciseListMiniComponent.PAGE_SIZE,
      params.name || null,
      params.areas.length > 0 ? params.areas : null
    )
  });

  public readonly exercises = computed<ExerciseDTO[]>(() => this._page.value()?.results ?? []);
  public readonly totalRecords = computed<number>(() => this._page.value()?.totalCount ?? 0);
  public readonly loading = this._page.isLoading;

  protected readonly firstShown = computed(() =>
    this.exercises().length === 0 ? 0 : this.pageIndex() * ExerciseListMiniComponent.PAGE_SIZE + 1);
  protected readonly lastShown = computed(() =>
    this.pageIndex() * ExerciseListMiniComponent.PAGE_SIZE + this.exercises().length);
  protected readonly hasPrevious = computed(() => this.pageIndex() > 0);
  protected readonly hasNext = computed(() => this.lastShown() < this.totalRecords());

  private readonly _searchBox = viewChild<ElementRef<HTMLInputElement>>('searchBox');

  constructor() {
    //Focus the search box on desktop only: on a phone it would pop the keyboard over the list
    afterNextRender(() => {
      if (window.matchMedia?.('(min-width: 576px)').matches) {
        this._searchBox()?.nativeElement.focus();
      }
    });
  }

  public selectExercise(exercise: ExerciseDTO): void {
    this.exerciseSelected.emit(exercise);
  }

  protected toggleTargetArea(targetArea: string): void {
    this.selectedTargetAreas.update(selected =>
      selected.includes(targetArea) ? selected.filter(a => a !== targetArea) : [...selected, targetArea]);
  }

  protected clearTargetAreas(): void {
    this.selectedTargetAreas.set([]);
  }

  protected previousPage(): void {
    this.pageIndex.update(i => Math.max(0, i - 1));
  }

  protected nextPage(): void {
    this.pageIndex.update(i => i + 1);
  }

  protected splitTargetAreas(exercise: ExerciseDTO): string[] {
    return exercise.targetAreas.split(',').map(area => area.trim()).filter(area => area.length > 0);
  }
}
