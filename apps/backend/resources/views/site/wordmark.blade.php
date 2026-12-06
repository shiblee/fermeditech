@if (preg_match('/^(Fer)(medi)(tech)$/i', $name, $m))
<span class="wordmark{{ isset($class) ? ' '.$class : '' }}"><span class="wm-blue">{{ $m[1] }}</span><span class="wm-red">{{ $m[2] }}</span><span class="wm-blue">{{ $m[3] }}</span></span>
@else
<span class="wordmark{{ isset($class) ? ' '.$class : '' }}">{{ $name }}</span>
@endif
